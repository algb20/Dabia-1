import { NextRequest, NextResponse } from "next/server"
import { getAdminClient } from "@/lib/dabia/db/admin"
import {
  piUidFromToken, getPiPayment, approvePiPayment, completePiPayment,
  piConfigured, AMOUNT_EPSILON, type PiPayment,
} from "@/lib/dabia/pi-platform"
import { isDemoListing } from "@/lib/dabia/catalogue"
import { rateLimit, sharedRateLimit, callerKey, tooMany, LIMITS } from "@/lib/dabia/rate-limit"

// ═══════════════════════════════════════════════════════════════════════════
// Pi Network Payment Server Approval — الموافقة الفعلية من جهة الخادم
//
// Pi's flow hands the server two decision points, and both are security
// boundaries, not formalities:
//
//   onReadyForServerApproval → we tell Pi "yes, charge this"
//   onReadyForServerCompletion → we tell Pi "yes, we received it"
//
// The amount, the memo and the metadata all originate in the browser, via
// Pi.createPayment(). A buyer can therefore open a 500π listing and ask Pi to
// charge 0.001π. Approving whatever paymentId arrives is what makes that
// work. So before approving we fetch the payment back from Pi and check it
// against the product's price as stored in our own database — the only
// number in the exchange the buyer cannot edit.
// ═══════════════════════════════════════════════════════════════════════════

/**
 * The price this payment is required to cover, computed from our own data.
 *
 * `metadata` is client-supplied, so a buyer can name any product here. That is
 * fine for this check: naming a cheaper product only lowers what they are
 * allowed to pay *for that product*, and the order row is priced from the
 * database independently (see app/api/dabia/orders/route.ts). What this stops
 * is the direct case — asking Pi for less than the item the metadata names.
 *
 * Returns null when the product cannot be priced, which fails the approval
 * closed rather than open. Returns "demo" for a seed listing: nobody is behind
 * it to ship, so it is refused here, before Pi charges anything. The orders
 * route deliberately does not repeat the check — by then the buyer has paid,
 * and refusing the order would only lose their record of it.
 */
async function expectedAmount(
  admin: ReturnType<typeof getAdminClient>,
  metadata: Record<string, unknown> | undefined,
): Promise<number | "demo" | null> {
  if (!admin || !metadata) return null

  const productId = metadata.productId
  if (productId === undefined || productId === null) return null

  const rawQty = Number(metadata.quantity ?? 1)
  const quantity = Number.isFinite(rawQty) && rawQty >= 1 ? Math.floor(rawQty) : 1

  const { data, error } = await admin
    .from("products")
    .select("price, active, seller_user_id, seller_name")
    .eq("id", productId)
    .maybeSingle()

  if (error || !data) return null
  if (data.active === false) return null
  if (isDemoListing(data.seller_user_id, data.seller_name)) return "demo"

  const price = Number(data.price)
  if (!Number.isFinite(price) || price < 0) return null

  return price * quantity
}

/** True once the escrow columns and the payout queue exist. Only a success is
 *  remembered, so checkout opens by itself when the database is set up. */
let ordersSeenReady = false
async function ordersReady(admin: NonNullable<ReturnType<typeof getAdminClient>>): Promise<boolean> {
  if (ordersSeenReady) return true
  const [orders, payouts] = await Promise.all([
    admin.from("orders").select("escrow_status, pi_payment_id").limit(1),
    admin.from("seller_payouts").select("id").limit(1),
  ])
  ordersSeenReady = !orders.error && !payouts.error
  return ordersSeenReady
}

export async function POST(req: NextRequest) {
  try {
    // Before anything else, including authentication. Verifying a Pi token
    // means calling Pi's /me, so an unauthenticated flood of junk tokens
    // would spend our Pi rate budget and take checkout down for everyone
    // long before any 401 was returned. Keyed on the address because at this
    // point there is no identity to key on.
    const rlKey = `payments:${callerKey(req)}`
    const verdict = rateLimit(rlKey, LIMITS.payment.limit, LIMITS.payment.windowMs)
    if (!verdict.ok) return tooMany(verdict.retryAfter)
    // The local map only sees this instance. This is the count every
    // instance shares, and the one that actually holds on Vercel.
    const shared = await sharedRateLimit(
      getAdminClient() as any, rlKey, LIMITS.payment.limit, LIMITS.payment.windowMs)
    if (shared && !shared.ok) return tooMany(shared.retryAfter)

    // A listed Pi app settles in Pi, so this route is the only payment rail
    // that matters on the Pi surface. It must never approve blindly.
    if (!piConfigured()) {
      // Previously this returned { ok: true, warning: "dev mode" }. On a
      // deployment missing the key, that silently approved and completed every
      // payment without Pi ever seeing it: the order was created, the seller
      // shipped, and no Pi moved. A missing key is now a hard failure.
      return NextResponse.json(
        { ok: false, error: "Payments are not configured on this server." },
        { status: 503 },
      )
    }

    const authHeader = req.headers.get("Authorization") ?? ""
    const supabaseToken = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : ""
    const piToken = req.headers.get("X-Pi-Token") ?? ""

    if (!supabaseToken && !piToken) {
      return NextResponse.json({ ok: false, error: "Authentication required" }, { status: 401 })
    }

    const admin = getAdminClient()
    if (!admin) {
      return NextResponse.json({ ok: false, error: "Not configured" }, { status: 503 })
    }

    let authenticated = false
    let callerPiUid: string | null = null

    if (supabaseToken) {
      const { error } = await admin.auth.getUser(supabaseToken)
      if (!error) authenticated = true
    }

    if (piToken) {
      callerPiUid = await piUidFromToken(piToken)
      if (callerPiUid) authenticated = true
    }

    if (!authenticated) {
      return NextResponse.json({ ok: false, error: "Invalid or expired session" }, { status: 401 })
    }

    const body = await req.json()
    const { action, paymentId, txid } = body

    if (!paymentId || typeof paymentId !== "string") {
      return NextResponse.json({ ok: false, error: "Missing paymentId" }, { status: 400 })
    }

    const payment = await getPiPayment(paymentId)
    if (!payment) {
      return NextResponse.json({ ok: false, error: "Unknown payment" }, { status: 404 })
    }

    // A Pi-authenticated caller may only act on their own payment. Without
    // this, any signed-in Pioneer could drive someone else's payment through
    // approval by guessing or replaying its identifier.
    if (callerPiUid && payment.user_uid && payment.user_uid !== callerPiUid) {
      return NextResponse.json({ ok: false, error: "Payment does not belong to this user" }, { status: 403 })
    }

    if (payment.status?.cancelled || payment.status?.user_cancelled) {
      return NextResponse.json({ ok: false, error: "Payment was cancelled" }, { status: 409 })
    }

    if (action === "approve") {
      // Replay guard: Pi is idempotent here, but re-approving a completed
      // payment is a signal worth refusing rather than quietly repeating.
      if (payment.status?.developer_completed) {
        return NextResponse.json({ ok: false, error: "Payment already completed" }, { status: 409 })
      }

      const required = await expectedAmount(admin, payment.metadata)
      if (required === null) {
        return NextResponse.json(
          { ok: false, error: "Could not price this order. Payment not approved." },
          { status: 422 },
        )
      }

      if (required === "demo") {
        return NextResponse.json(
          { ok: false, error: "This is a demo product and cannot be bought. You have not been charged." },
          { status: 409 },
        )
      }

      const paid = Number(payment.amount)
      if (!Number.isFinite(paid) || paid + AMOUNT_EPSILON < required) {
        // The whole point of the route. Declining here means Pi never charges.
        return NextResponse.json(
          {
            ok: false,
            error: `Payment amount does not cover this order (expected ${required}π).`,
          },
          { status: 422 },
        )
      }

      // Approving lets Pi take the money. If the order could not be saved or the
      // seller's payout queued afterwards, the buyer would pay for nothing, so
      // the tables both steps need are checked while declining is still free.
      if (!(await ordersReady(admin))) {
        return NextResponse.json(
          { ok: false, error: "Checkout is not open yet. You have not been charged." },
          { status: 503 },
        )
      }

      const { ok, data } = await approvePiPayment(paymentId)
      return NextResponse.json({ ok, data }, { status: ok ? 200 : 502 })
    }

    if (action === "complete") {
      if (!txid || typeof txid !== "string") {
        return NextResponse.json({ ok: false, error: "Missing txid" }, { status: 400 })
      }

      // Only a payment we ourselves approved may be completed. Otherwise the
      // amount check above could be stepped over by calling complete directly.
      if (!payment.status?.developer_approved) {
        return NextResponse.json({ ok: false, error: "Payment was not approved" }, { status: 409 })
      }

      const { ok, data } = await completePiPayment(paymentId, txid)

      // Pi has the money now. The order is created by a separate call that can
      // fail, and until this row existed nothing on the server knew the
      // payment had happened — so the "quote this reference to support"
      // message pointed at nothing anyone could look up. Recorded before the
      // order is attempted, an orphan is just a row here with no order.
      //
      // Never let this break the completion it records: the payment is real
      // whether or not the log succeeds.
      if (ok) {
        try {
          const admin = getAdminClient()
          if (admin) {
            await admin.from("pi_payments_in").upsert({
              pi_payment_id: paymentId,
              pi_uid:        payment.user_uid ?? null,
              amount:        Number(payment.amount) || null,
              txid,
            }, { onConflict: "pi_payment_id" })
          }
        } catch { /* مقصود */ }
      }

      return NextResponse.json({ ok, data }, { status: ok ? 200 : 502 })
    }

    return NextResponse.json({ ok: false, error: "Unknown action" }, { status: 400 })
  } catch (e) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : "Server error" }, { status: 500 })
  }
}
