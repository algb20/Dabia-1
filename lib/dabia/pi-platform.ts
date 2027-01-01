// ═══════════════════════════════════════════════════════════════════════════
// Pi Platform API — العميل الموحَّد لخادمنا فقط
//
// Every call here is server-only: it carries PI_API_KEY, which must never
// reach a browser. Importing this module from client code throws, the same
// guard lib/dabia/db/admin.ts uses.
//
// Why one module: the payments route and the orders route both need to ask Pi
// "is this payment real, whose is it, and was it completed?". They had two
// separate copies of that question, which is how two copies drift apart —
// one gets a check the other does not. There is now one implementation and
// one answer.
// ═══════════════════════════════════════════════════════════════════════════

if (typeof window !== "undefined") {
  throw new Error("lib/dabia/pi-platform is server-only and must not be imported in the browser")
}

export const PI_API_BASE = "https://api.minepi.com/v2"

const PI_API_KEY = process.env.PI_API_KEY

/** The payment record as Pi reports it. This is the authoritative copy. */
export type PiPayment = {
  identifier: string
  /** The Pioneer who owns this payment. Bind every action to this. */
  user_uid: string
  amount: number
  memo?: string
  /** Client-supplied. Never trust a value read from here without checking it. */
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

export function piConfigured(): boolean {
  return typeof PI_API_KEY === "string" && PI_API_KEY.length > 0
}

/**
 * Resolves a Pioneer's access token to their uid, or null when the token is
 * not valid. The uid is the only identity in the exchange the holder of the
 * token cannot choose.
 */
export async function piUidFromToken(piToken: string): Promise<string | null> {
  return (await piMeFromToken(piToken))?.uid ?? null
}

/** The same check, keeping the username Pi vouches for alongside the uid. */
export async function piMeFromToken(piToken: string): Promise<{ uid: string; username: string | null } | null> {
  if (!piToken) return null
  try {
    const res = await fetch(`${PI_API_BASE}/me`, {
      headers: { Authorization: `Bearer ${piToken}` },
      cache: "no-store",
    })
    if (!res.ok) return null
    const me = await res.json()
    if (typeof me?.uid !== "string" || !me.uid) return null
    return { uid: me.uid, username: typeof me.username === "string" && me.username ? me.username : null }
  } catch {
    return null
  }
}

/** Reads a payment back from Pi. Returns null on any failure — fail closed. */
export async function getPiPayment(paymentId: string): Promise<PiPayment | null> {
  if (!piConfigured() || !paymentId) return null
  try {
    const res = await fetch(`${PI_API_BASE}/payments/${encodeURIComponent(paymentId)}`, {
      headers: { Authorization: `Key ${PI_API_KEY}` },
      cache: "no-store",
    })
    if (!res.ok) return null
    return (await res.json()) as PiPayment
  } catch {
    return null
  }
}

/** Tells Pi to let the Pioneer submit this payment to the blockchain. */
export async function approvePiPayment(paymentId: string) {
  const res = await fetch(`${PI_API_BASE}/payments/${encodeURIComponent(paymentId)}/approve`, {
    method: "POST",
    headers: { Authorization: `Key ${PI_API_KEY}` },
  })
  return { ok: res.ok, data: await res.json().catch(() => null) }
}

/** Tells Pi we have seen the transaction land. */
export async function completePiPayment(paymentId: string, txid: string) {
  const res = await fetch(`${PI_API_BASE}/payments/${encodeURIComponent(paymentId)}/complete`, {
    method: "POST",
    headers: { Authorization: `Key ${PI_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ txid }),
  })
  return { ok: res.ok, data: await res.json().catch(() => null) }
}

// ── فحص الدفعة مقابل الطلب ───────────────────────────────────────────────────

/** Floating-point slack, so an exact payment is never rejected for 1e-9. */
export const AMOUNT_EPSILON = 1e-6

export type PaymentCheck =
  | { ok: true; payment: PiPayment }
  | { ok: false; status: number; error: string }

/**
 * The one question worth asking before an order exists: is this a real,
 * finished Pi payment, made by this buyer, for this product, covering this
 * much?
 *
 * Every argument that describes the purchase must come from our own database,
 * never from the request body. The buyer controls the body; they do not
 * control the products row.
 */
export async function verifyPaymentForOrder(opts: {
  paymentId: string
  /** The buyer's Pi uid, established by a verified token or their account row. */
  buyerPiUid: string | null
  /** The product id this order is for, as our database knows it. */
  productId: string | number
  /** The total this order must cover, computed from our own price column. */
  requiredAmount: number
}): Promise<PaymentCheck> {
  const { paymentId, buyerPiUid, productId, requiredAmount } = opts

  if (!piConfigured()) {
    return { ok: false, status: 503, error: "Payments are not configured on this server." }
  }
  if (!paymentId) {
    return { ok: false, status: 402, error: "This order has no payment." }
  }

  const payment = await getPiPayment(paymentId)
  if (!payment) {
    return { ok: false, status: 402, error: "Pi does not recognise this payment." }
  }

  if (payment.status?.cancelled || payment.status?.user_cancelled) {
    return { ok: false, status: 409, error: "This payment was cancelled." }
  }

  // The payment must be finished. An approved-but-unsettled payment is a
  // promise, and an order created against a promise is an order the seller
  // ships for nothing if the Pioneer walks away before submitting it.
  const settled =
    payment.status?.developer_completed === true ||
    payment.status?.transaction_verified === true
  if (!settled) {
    return { ok: false, status: 402, error: "This payment has not completed yet." }
  }

  // Whose payment is it? Without this, one Pioneer could quote another's
  // payment identifier and have an order created off someone else's money.
  if (buyerPiUid && payment.user_uid && payment.user_uid !== buyerPiUid) {
    return { ok: false, status: 403, error: "This payment belongs to another account." }
  }

  // What was it for? The buyer writes the metadata, so this does not prove
  // intent on its own — but together with the amount check it stops a payment
  // for a cheap item being spent on an expensive one.
  const paidFor = payment.metadata?.productId
  if (paidFor !== undefined && String(paidFor) !== String(productId)) {
    return { ok: false, status: 409, error: "This payment was made for a different listing." }
  }

  const paid = Number(payment.amount)
  if (!Number.isFinite(paid) || paid + AMOUNT_EPSILON < requiredAmount) {
    return {
      ok: false,
      status: 402,
      error: `This payment does not cover the order (${requiredAmount}π required).`,
    }
  }

  return { ok: true, payment }
}
