// ═══════════════════════════════════════════════════════════════════════════
// Pi payments — every step where money is involved, decided on the server.
//
//   quote     what it costs right now, with every reason to refuse
//   approve   check again, write down what it is for, then tell Pi "charge"
//   complete  tell Pi we saw it, then deliver the order or the plan
//   recover   finish or close a payment that was interrupted
//
// The browser picks the amount it asks Pi for, so approve compares it with our
// own price before Pi takes anything. The rules are in lib/dabia/checkout.ts.
// ═══════════════════════════════════════════════════════════════════════════
import { NextRequest, NextResponse } from "next/server"
import { getAdminClient } from "@/lib/dabia/db/admin"
import { piUidFromToken, getPiPayment, piConfigured } from "@/lib/dabia/pi-platform"
import { pickAccount } from "@/lib/dabia/identity"
import { approveIntent, completeIntent, currentPlan, quoteOrder, quotePlan, settleUnfinished } from "@/lib/dabia/checkout"
import { rateLimit, sharedRateLimit, callerKey, tooMany, LIMITS } from "@/lib/dabia/rate-limit"

const fail = (status: number, error: string) => NextResponse.json({ ok: false, error }, { status })

/** True once every table a paid order needs exists. Only a success is
 *  remembered, so checkout opens by itself when the database is set up. */
let seenReady = false
async function ready(admin: NonNullable<ReturnType<typeof getAdminClient>>): Promise<boolean> {
  if (seenReady) return true
  const checks = await Promise.all([
    admin.from("orders").select("escrow_status, pi_payment_id, discount").limit(1),
    admin.from("seller_payouts").select("id").limit(1),
    admin.from("payment_intents").select("pi_payment_id").limit(1),
  ])
  return (seenReady = checks.every((c) => !c.error))
}

export async function POST(req: NextRequest) {
  try {
    // First, before Pi's /me: an unauthenticated flood must be cheap to refuse
    // and must not spend our Pi request budget.
    const key = `payments:${callerKey(req)}`
    const gate = rateLimit(key, LIMITS.payment.limit, LIMITS.payment.windowMs)
    if (!gate.ok) return tooMany(gate.retryAfter)
    const admin = getAdminClient()
    const shared = await sharedRateLimit(admin as any, key, LIMITS.payment.limit, LIMITS.payment.windowMs)
    if (shared && !shared.ok) return tooMany(shared.retryAfter)

    if (!piConfigured() || !admin) return fail(503, "Payments are not configured on this server.")

    // الدفع بهويّة Pi وحدها: هي المالكة للدفعة، ولا يُقبل دونها شيء.
    const uid = await piUidFromToken(req.headers.get("X-Pi-Token") ?? "")
    if (!uid) return fail(401, "Sign in with Pi again, then retry.")
    const { data: rows } = await admin.from("users").select("id").eq("pi_uid", uid)
    const userId = Number(pickAccount(rows)?.id)
    if (!Number.isFinite(userId)) return fail(401, "Sign in with Pi again, then retry.")

    const body = await req.json().catch(() => ({}) as any)
    const { action, paymentId } = body

    if (action === "quote") {
      if (!(await ready(admin))) return fail(503, "Checkout is not open yet.")
      const q = body.plan ? await quotePlan(admin, userId, body.plan) : await quoteOrder(admin, userId, body.order ?? {})
      if (!q.ok) return fail(q.status, q.error)
      return NextResponse.json(body.plan ? { ...q, current: await currentPlan(admin, userId) } : q)
    }

    if (!paymentId || typeof paymentId !== "string") return fail(400, "Missing paymentId")
    const payment = await getPiPayment(paymentId)
    if (!payment) return fail(404, "Pi does not recognise this payment.")
    if (payment.user_uid !== uid) return fail(403, "This payment belongs to another account.")

    const stopped = payment.status?.cancelled || payment.status?.user_cancelled
    if (action === "approve") {
      if (stopped) return fail(409, "This payment was cancelled.")
      if (payment.status?.developer_completed) return fail(409, "This payment is already finished.")
      // Approving lets Pi take the money, so the tables the order needs are
      // checked while declining is still free.
      if (!(await ready(admin))) return fail(503, "Checkout is not open yet. You have not been charged.")
      const r = await approveIntent(admin, payment, userId, body)
      return r.ok ? NextResponse.json(r) : fail(r.status, r.error)
    }
    if (action === "complete" || action === "recover") {
      if (stopped && action === "complete") return fail(409, "This payment was cancelled.")
      const r = action === "complete" ? await completeIntent(admin, payment, typeof body.txid === "string" ? body.txid : undefined)
        : await settleUnfinished(admin, payment)
      return r.ok ? NextResponse.json(r) : fail(r.status, r.error)
    }
    return fail(400, "Unknown action")
  } catch (e) {
    console.error("[payments]", e instanceof Error ? e.message : e)
    return fail(500, "Something went wrong on our side. If you already paid, Dabia will finish it automatically.")
  }
}
