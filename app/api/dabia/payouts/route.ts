// ═══════════════════════════════════════════════════════════════════════════
// Seller payouts — تسوية مستحقّات البائعين عبر دفع App-to-User
//
// حين يؤكّد المشتري الاستلام، يُكتب صفّ في seller_payouts بحالة pending. هذا
// المسار هو ما يصرف تلك الصفوف فعلياً.
//
// ── لماذا طابور، لا حلقة ────────────────────────────────────────────────────
// Pi allows the app wallet ONE App-to-User payment in flight at a time:
// creating a second while the first is unfinished fails with
// `ongoing_payment_found`, and the docs say to resolve the outstanding one
// first via getIncompleteServerPayments. Two payouts in parallel also share
// the wallet's Stellar sequence number, so they can invalidate each other.
//
// So this drains strictly one at a time, oldest first, and is safe to call
// again while a previous call is still working: the claim step moves a row
// out of `pending` before any network call, so a second invocation finds
// nothing to do rather than paying twice.
//
// ── ما ينقص لتشغيله ─────────────────────────────────────────────────────────
// A2U needs the app wallet's private seed to sign the blockchain transaction.
// Until PI_WALLET_PRIVATE_SEED is set, this route reports what is owed and to
// whom and changes nothing. It does NOT pretend to pay: a payout that silently
// no-ops is worse than one that is plainly pending, because the seller
// believes they were paid. Signing and the never-twice rules live in
// lib/dabia/wallet-pay.ts.
// ═══════════════════════════════════════════════════════════════════════════
import { NextRequest, NextResponse } from "next/server"
import type { SupabaseClient } from "@supabase/supabase-js"
import { escrowVerdict, type StatusEvent } from "@/lib/dabia/escrow"
import { sweepIntents, sweepPlans } from "@/lib/dabia/checkout"
import { notifyMany, pi, type NotifyInput } from "@/lib/dabia/notify"
import { getAdminClient } from "@/lib/dabia/db/admin"
import { clearUnfinished, payFromWallet, resolveEarlier, SETTLE_MS, walletReady } from "@/lib/dabia/wallet-pay"

export const dynamic = "force-dynamic"
export const maxDuration = 60

const CRON_SECRET = process.env.CRON_SECRET

/**
 * How many payouts one invocation will attempt. Pi serialises them anyway,
 * and on the Hobby plan Vercel allows one cron run a day — so this must
 * clear a day's sellers in a single pass, not five. Raise the cron to
 * hourly (and lower this) on Pro, where payouts settle within the hour.
 */
const BATCH = 40
/** أقصى عدد طلبات محجوزة تُفحص في التشغيلة الواحدة. */
const SWEEP_BATCH = 200

// الشكل الذي يقرؤه المسح. صريح لأنّ القالب `as any` هو ما أخفى غياب
// has_open_dispute عن صفحة الطلبات: حقل مكتوب يتحقّق منه المُترجِم، وحقل
// خلف قالب لا يتحقّق منه أحد. أيّ عمود يُحذف من select أدناه يصير خطأ بناء.
type SweepOrder = {
  id: number
  user_id: number | null
  seller_user_id: number | null
  total_price: number | string | null
  escrow_status: string | null
  status: string | null
  created_at: string | null
  status_history: StatusEvent[] | null
}


/** Stop starting payments here, well inside maxDuration: each takes several
 *  seconds on the chain, and whatever is left stays queued for the next run. */
const PAY_UNTIL_MS = 30_000
/** A payout that has failed this many times stops being retried automatically. */
const MAX_ATTEMPTS = 5

/**
 * Only this project's scheduler may drain the queue. Vercel cron requests
 * carry the deployment's CRON_SECRET; an unauthenticated caller must not be
 * able to trigger payouts, even though they cannot redirect where the money
 * goes — forcing retries burns the wallet's sequence numbers.
 */
function authorised(req: NextRequest): boolean {
  if (!CRON_SECRET) return false
  const header = req.headers.get("Authorization") ?? ""
  return header === `Bearer ${CRON_SECRET}`
}

// ── حسم الضمان المنتهية مهلته ──────────────────────────────────────────────
//
// The escrow had no deadlines, which left two states that never resolve: a
// buyer who never confirms means the seller is never paid, and a seller who
// never ships leaves the buyer's money held with no way back. The rules live
// in lib/dabia/escrow.ts and are tested there; this applies them.
//
// Each order is claimed with a compare-and-set on escrow_status before
// anything else happens to it, so two overlapping runs cannot both settle
// the same order.
async function sweepEscrow(admin: SupabaseClient): Promise<{ released: number; refunded: number; errors: number }> {
  const out = { released: 0, refunded: 0, errors: 0 }
  const news: NotifyInput[] = []

  const { data: held } = await admin
    .from("orders")
    .select("id, user_id, seller_user_id, total_price, escrow_status, status, created_at, status_history")
    .eq("escrow_status", "held")
    .order("created_at", { ascending: true })
    .limit(SWEEP_BATCH)
    .returns<SweepOrder[]>()

  if (!held?.length) return out

  // One query for every dispute in the batch rather than one per order.
  const { data: disputes } = await admin
    .from("order_disputes")
    .select("order_id")
    .eq("status", "open")
    .in("order_id", held.map((o) => o.id))
  const disputed = new Set((disputes ?? []).map((d: any) => d.order_id))

  const now = Date.now()

  for (const order of held) {
    const verdict = escrowVerdict(
      { ...order, has_open_dispute: disputed.has(order.id) },
      now,
    )
    if (verdict.action === "hold") continue

    const next = verdict.action === "release" ? "released" : "refunded"

    // For a release the seller must be owed the money before it reads as
    // released, for the same reason confirmReceived queues first: otherwise
    // there is a window where the money is gone and no row says to whom.
    if (verdict.action === "release") {
      const { error: qErr } = await admin.from("seller_payouts").insert({
        order_id:       order.id,
        seller_user_id: order.seller_user_id,
        amount:         order.total_price,
        status:         "pending",
        reason:         "escrow_auto_release",
      })
      // 23505 is the unique index on order_id: a payout for this order is
      // already queued. That is not a failure — it is this sweep retrying an
      // order whose payout row was written on an earlier run but whose status
      // update then failed. Treating the duplicate as fatal stalled it
      // permanently: the insert could never succeed again, so the order stayed
      // held forever with a pending payout that the drainer now refuses to pay
      // because the order never reads released. The money is already owed to
      // the right seller, so carry on to the update and finish the release.
      if (qErr && (qErr as any).code !== "23505") { out.errors++; continue }
    } else {
      // A refund was a status change and nothing else — the order read
      // "refunded", the buyer was notified, and the Pi never moved. It goes
      // through the same queue, paid to the buyer.
      const { error: rErr } = await admin.from("seller_payouts").insert({
        order_id:       order.id,
        seller_user_id: order.seller_user_id,
        payee_user_id:  order.user_id,
        amount:         order.total_price,
        status:         "pending",
        reason:         "buyer_refund",
      })
      if (rErr && (rErr as any).code !== "23505") { out.errors++; continue }
    }

    const { data: claimed, error } = await admin.from("orders").update({
      escrow_status:     next,
      escrow_released_at: new Date().toISOString(),
      status:            verdict.action === "refund" ? "cancelled" : "delivered",
      tracking_note:     verdict.action === "release"
        ? `Released automatically: ${verdict.reason}`
        : `Refunded automatically: ${verdict.reason}`,
      updated_at:        new Date().toISOString(),
    }).eq("id", order.id).eq("escrow_status", "held").select("id").maybeSingle()

    if (error || !claimed) { out.errors++; continue }
    if (verdict.action === "release") out.released++; else out.refunded++

    // Money just moved without anyone asking it to. Both sides are told.
    if (verdict.action === "release") {
      news.push({
        userId: order.seller_user_id ?? 0, kind: "payment",
        title: "Payment released to you",
        body: `${pi(order.total_price)} for order #${order.id} was released automatically — the buyer did not raise a dispute within the confirmation window.`,
      })
      news.push({
        userId: order.user_id ?? 0, kind: "order",
        title: "Your order completed",
        body: `${pi(order.total_price)} for order #${order.id} was released to the seller, as the confirmation window passed without a dispute.`,
      })
    } else {
      news.push({
        userId: order.user_id ?? 0, kind: "refund",
        title: "You were refunded",
        body: `The seller did not ship order #${order.id} in time, so ${pi(order.total_price)} was refunded to you automatically.`,
      })
      news.push({
        userId: order.seller_user_id ?? 0, kind: "order",
        title: "An order was refunded",
        body: `Order #${order.id} was refunded to the buyer because it was not shipped within the dispatch window.`,
      })
    }
  }

  await notifyMany(admin, news)
  return out
}

export async function GET(req: NextRequest) {
  if (!authorised(req)) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 })
  }

  const admin = getAdminClient()
  if (!admin) return NextResponse.json({ ok: false, error: "Not configured" }, { status: 503 })

  // Settle expired escrow before draining, so anything that came due today
  // is in the queue this run rather than waiting another day.
  const swept = await sweepEscrow(admin)

  // Payments cut off half way, and plans that ended or are about to. Neither
  // may stop the payouts below.
  const intents = await sweepIntents(admin).catch(() => null)
  const plans = await sweepPlans(admin).catch(() => null)

  // A run that died after claiming a row left it "sent" for good. Once it is too
  // old to belong to a live run it goes back in the queue; its saved hash is
  // what keeps it from being paid again.
  const stale = new Date(Date.now() - SETTLE_MS).toISOString()
  await admin.from("seller_payouts").update({ status: "pending" }).eq("status", "sent").lt("updated_at", stale)

  const { data: pending, error } = await admin
    .from("seller_payouts")
    .select("id, order_id, seller_user_id, payee_user_id, amount, attempts, pi_payment_id, pi_tx_id, updated_at")
    .eq("status", "pending")
    // A signed payment is always followed up, however many attempts it took.
    .or(`attempts.lt.${MAX_ATTEMPTS},pi_tx_id.not.is.null`)
    .order("created_at", { ascending: true })
    .limit(BATCH)

  if (error) {
    return NextResponse.json({ ok: false, error: error.message }, { status: 500 })
  }

  // ── لا يُدفع إلا لطلب مُحرَّر فعلاً ──────────────────────────────────
  // A queued row is not by itself permission to pay. Both writers insert the
  // payout before they mark the order released, deliberately, so that money
  // is never owed to nobody — which leaves a window where the row exists and
  // the order update then fails, or its compare-and-set matches nothing
  // because something else moved the order first. The order stays "held",
  // the buyer can still dispute it and be refunded, and this queue would
  // have paid the seller anyway: the same Pi twice.
  //
  // One batched query, not one per payout. Anything whose order is not
  // released is left pending rather than cancelled — the sweep may well
  // release it on a later run, and a row held back loses nobody anything.
  let payable = pending ?? []
  let withheld = 0
  if (payable.length) {
    // Direction decides which order state authorises the payment: a payout to
    // the seller needs "released", a refund to the buyer needs "refunded".
    // Checking only for "released" would withhold every refund forever.
    const { data: settledOrders } = await admin
      .from("orders")
      .select("id, escrow_status")
      .in("id", payable.map((p) => p.order_id))
      .in("escrow_status", ["released", "refunded"])
      .not("pi_payment_id", "is", null)   // never pay out an order Pi took no money for
    const stateOf = new Map((settledOrders ?? []).map((o) => [o.id, o.escrow_status]))
    const before = payable.length
    payable = payable.filter((p) => {
      const want = p.payee_user_id ? "refunded" : "released"
      return stateOf.get(p.order_id) === want
    })
    withheld = before - payable.length
  }

  const owed = payable.reduce((sum, p) => sum + Number(p.amount ?? 0), 0)

  if (!walletReady()) {
    // Report, do not pretend. The queue is intact and nothing is lost; it
    // drains as soon as the wallet seed is configured.
    return NextResponse.json({
      ok: true,
      drained: 0,
      intents, plans,
      queued: payable.length,
      withheld,
      owed: Number(owed.toFixed(7)),
      blocked: "PI_WALLET_PRIVATE_SEED is missing or not valid, so no App-to-User payment can be signed.",
    })
  }

  // ── التصريف: واحدة تلو الأخرى، بمطالبة الصفّ قبل أي اتصال شبكي ──────────
  const started = Date.now()
  const results: Array<{ id: number; ok: boolean; detail: string }> = []
  const settle = (id: number, paymentId: string, txid: string) => admin.from("seller_payouts").update({
    status: "settled", pi_payment_id: paymentId || null, pi_tx_id: txid, failure_reason: null,
    settled_at: new Date().toISOString(), updated_at: new Date().toISOString(),
  }).eq("id", id)

  // An unfinished payment blocks every new one, and one still in doubt means
  // the wallet must not sign anything else yet.
  const clear = await clearUnfinished(async (paymentId) => {
    const { data, error } = await admin.from("seller_payouts")
      .select("pi_payment_id, pi_tx_id, updated_at").eq("pi_payment_id", paymentId).maybeSingle()
    if (error) throw new Error("Could not read the payout queue")
    return data ? { paymentId, txid: data.pi_tx_id, at: Date.parse(data.updated_at) } : null
  }).catch(() => false)
  if (!clear) {
    return NextResponse.json({
      ok: true, intents, plans, drained: 0, queued: payable.length, withheld, owed: Number(owed.toFixed(7)),
      blocked: "An earlier payment is not settled yet. Nothing new was sent; the next run checks again.",
    })
  }

  for (const row of payable) {
    if (Date.now() - started > PAY_UNTIL_MS) break

    const earlier = await resolveEarlier({ paymentId: row.pi_payment_id, txid: row.pi_tx_id, at: Date.parse(row.updated_at) })
    if (earlier?.state === "paid") {
      await settle(row.id, earlier.paymentId, earlier.txid)
      results.push({ id: row.id, ok: true, detail: earlier.txid })
      continue
    }
    if (earlier) { results.push({ id: row.id, ok: false, detail: earlier.detail }); continue }

    if (Number(row.attempts ?? 0) >= MAX_ATTEMPTS) {
      await admin.from("seller_payouts").update({ status: "failed", updated_at: new Date().toISOString() }).eq("id", row.id).eq("status", "pending")
      results.push({ id: row.id, ok: false, detail: "Stopped after too many attempts. Nothing was sent." })
      continue
    }

    // Claim first. A second invocation of this route, or the next cron tick
    // firing while this one is still running, must not pick the same row up.
    const attempts = Number(row.attempts ?? 0) + 1
    const { data: claimed } = await admin
      .from("seller_payouts")
      .update({ status: "sent", attempts, pi_payment_id: null, pi_tx_id: null, updated_at: new Date().toISOString() })
      .eq("id", row.id)
      .eq("status", "pending")          // compare-and-set: only one claimant wins
      .eq("attempts", Number(row.attempts ?? 0))   // and only for the state read above
      .select("id")
      .maybeSingle()
    if (!claimed) continue

    const { data: payee } = await admin
      .from("users").select("pi_uid").eq("id", row.payee_user_id ?? row.seller_user_id).maybeSingle()
    const outcome = !payee?.pi_uid
      ? { state: "failed" as const, detail: "The payee has no Pi account to pay" }
      : await payFromWallet(
          { uid: String(payee.pi_uid), amount: Number(row.amount), memo: `Dabia order #${row.order_id}`, metadata: { orderId: row.order_id, payoutId: row.id } },
          async ({ paymentId, txid }) => {
            const { data } = await admin.from("seller_payouts")
              .update({ pi_payment_id: paymentId, pi_tx_id: txid, updated_at: new Date().toISOString() })
              .eq("id", row.id).eq("status", "sent").select("id").maybeSingle()
            return !!data
          },
        ).catch((e) => ({ state: "failed" as const, detail: e instanceof Error ? e.message : "Unknown payout failure" }))

    if (outcome.state === "paid") {
      await settle(row.id, outcome.paymentId, outcome.txid)
      results.push({ id: row.id, ok: true, detail: outcome.txid })
      continue
    }
    results.push({ id: row.id, ok: false, detail: outcome.detail })
    if (outcome.state === "busy") {
      await admin.from("seller_payouts").update({ status: "pending", attempts: attempts - 1, updated_at: new Date().toISOString() }).eq("id", row.id)
      break
    }
    // In doubt: stays "sent" with its hash, and no other payment is signed in
    // this run. The stale sweep above brings it back to be checked.
    if (outcome.state === "unknown") {
      await admin.from("seller_payouts").update({ failure_reason: outcome.detail.slice(0, 500) }).eq("id", row.id)
      break
    }
    // Back to pending so the next tick retries, unless it has failed too
    // often — then it stops and waits for a person to look at it.
    await admin.from("seller_payouts").update({
      status: attempts >= MAX_ATTEMPTS ? "failed" : "pending",
      failure_reason: outcome.detail.slice(0, 500),
      updated_at: new Date().toISOString(),
    }).eq("id", row.id)
  }

  return NextResponse.json({
    ok: true,
    intents, plans,
    drained: results.filter(r => r.ok).length,
    failed:  results.filter(r => !r.ok).length,
    results,
  })
}
