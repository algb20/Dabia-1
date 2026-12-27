import { NextRequest, NextResponse } from "next/server"
import { getAdminClient } from "@/lib/dabia/db/admin"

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

const PI_API_BASE = "https://api.minepi.com/v2"
const PI_API_KEY  = process.env.PI_API_KEY

/** Floating-point slack, so an exact payment is never rejected for 1e-9. */
const AMOUNT_EPSILON = 1e-6

type PiPayment = {
  identifier: string
  user_uid: string
  amount: number
  memo?: string
  metadata?: Record<string, unknown>
  status?: {
    developer_approved?: boolean
    transaction_verified?: boolean
    developer_completed?: boolean
    cancelled?: boolean
    user_cancelled?: boolean
  }
  transaction?: { txid: string; verified: boolean } | null
}

/**
 * Resolves a Pi access token to its uid. Returns null when the token is not
 * valid. Previously this returned a bare boolean, which meant an authenticated
 * Pioneer could approve a payment belonging to somebody else.
 */
async function piUidFromToken(piToken: string): Promise<string | null> {
  try {
    const res = await fetch(`${PI_API_BASE}/me`, {
      headers: { Authorization: `Bearer ${piToken}` },
    })
    if (!res.ok) return null
    const me = await res.json()
    return typeof me?.uid === "string" ? me.uid : null
  } catch {
    return null
  }
}

/** Reads a payment back from Pi. This is the authoritative copy. */
async function getPiPayment(paymentId: string): Promise<PiPayment | null> {
  try {
    const res = await fetch(`${PI_API_BASE}/payments/${paymentId}`, {
      headers: { Authorization: `Key ${PI_API_KEY}` },
      cache: "no-store",
    })
    if (!res.ok) return null
    return (await res.json()) as PiPayment
  } catch {
    return null
  }
}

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
 * closed rather than open.
 */
async function expectedAmount(
  admin: ReturnType<typeof getAdminClient>,
  metadata: Record<string, unknown> | undefined,
): Promise<number | null> {
  if (!admin || !metadata) return null

  const productId = metadata.productId
  if (productId === undefined || productId === null) return null

  const rawQty = Number(metadata.quantity ?? 1)
  const quantity = Number.isFinite(rawQty) && rawQty >= 1 ? Math.floor(rawQty) : 1

  const { data, error } = await admin
    .from("products")
    .select("price, active")
    .eq("id", productId)
    .maybeSingle()

  if (error || !data) return null
  if (data.active === false) return null

  const price = Number(data.price)
  if (!Number.isFinite(price) || price < 0) return null

  return price * quantity
}

export async function POST(req: NextRequest) {
  try {
    // A listed Pi app settles in Pi, so this route is the only payment rail
    // that matters on the Pi surface. It must never approve blindly.
    if (!PI_API_KEY) {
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

      const res = await fetch(`${PI_API_BASE}/payments/${paymentId}/approve`, {
        method: "POST",
        headers: { Authorization: `Key ${PI_API_KEY}` },
      })
      const data = await res.json()
      return NextResponse.json({ ok: res.ok, data }, { status: res.ok ? 200 : 502 })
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

      const res = await fetch(`${PI_API_BASE}/payments/${paymentId}/complete`, {
        method: "POST",
        headers: { Authorization: `Key ${PI_API_KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify({ txid }),
      })
      const data = await res.json()
      return NextResponse.json({ ok: res.ok, data }, { status: res.ok ? 200 : 502 })
    }

    return NextResponse.json({ ok: false, error: "Unknown action" }, { status: 400 })
  } catch (e) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : "Server error" }, { status: 500 })
  }
}
