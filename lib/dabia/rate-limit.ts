// ═══════════════════════════════════════════════════════════════════════════
// حدّ المعدّل — طبقة رقيقة أمام المسارات التي تُكلِّف شيئاً
//
// There was no limit of any kind on any route. Every endpoint that writes,
// prices, or calls Pi could be hit as fast as a script can open sockets.
// What that buys an attacker here:
//
//   • /api/dabia/orders  — enumerate product ids, or hammer `create` with a
//     settled payment id hoping two requests land either side of the
//     reuse check.
//   • /api/dabia/payments — drive approve/complete loops against Pi, which
//     rate-limits us in turn and takes down checkout for everyone.
//   • any authenticated route — walk the id space of orders and disputes.
//
// ── حدود ذاكرة العملية ──────────────────────────────────────────────────────
// This counts in the process, not in a shared store, so on a platform that
// runs several lambdas the real ceiling is the limit times the number of warm
// instances. That is a weaker guarantee than Redis would give and it is
// stated plainly rather than implied: it turns a thousand-a-second script
// into a handful a second, which is the difference that matters for scripted
// abuse. The correctness guards — the payment check, the unique index on
// pi_payment_id, the compare-and-set on escrow — do not depend on it.
// ═══════════════════════════════════════════════════════════════════════════

type Bucket = { count: number; resetAt: number }

const buckets = new Map<string, Bucket>()

/** Stops the map growing without bound on a long-lived instance. */
let lastSweep = 0
function sweep(now: number) {
  if (now - lastSweep < 60_000) return
  lastSweep = now
  for (const [key, b] of buckets) if (b.resetAt <= now) buckets.delete(key)
}

export type RateVerdict = { ok: true } | { ok: false; retryAfter: number }

/**
 * Counts one hit against `key`. Returns how long to wait when the window is
 * full, so the caller can send a real Retry-After rather than a bare 429.
 */
export function rateLimit(key: string, limit: number, windowMs: number): RateVerdict {
  const now = Date.now()
  sweep(now)

  const b = buckets.get(key)
  if (!b || b.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs })
    return { ok: true }
  }
  if (b.count >= limit) {
    return { ok: false, retryAfter: Math.max(1, Math.ceil((b.resetAt - now) / 1000)) }
  }
  b.count++
  return { ok: true }
}

/**
 * Identifies the caller for limiting. Prefers the authenticated identity,
 * because that is the thing an attacker cannot rotate for free; falls back to
 * the forwarded address, which they can, but which still costs them something.
 */
export function callerKey(req: Request, identity?: string | null): string {
  if (identity) return `id:${identity}`
  const fwd = req.headers.get("x-forwarded-for") ?? ""
  const ip = fwd.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "unknown"
  return `ip:${ip}`
}

/** Shapes a 429 with the header a well-behaved client will honour. */
export function tooMany(retryAfter: number): Response {
  return new Response(
    JSON.stringify({ error: "Too many requests. Slow down and try again." }),
    {
      status: 429,
      headers: { "Content-Type": "application/json", "Retry-After": String(retryAfter) },
    },
  )
}

// ── الحدود المستعملة ────────────────────────────────────────────────────────
// Deliberately generous for a person and tight for a script. A buyer places
// an order every few minutes at most; nobody browses by calling the orders
// API sixty times a minute.
export const LIMITS = {
  /** Creating orders: the expensive path, and the one worth abusing. */
  orderCreate:  { limit: 10,  windowMs: 60_000 },
  /** Reading your own orders, disputes, tracking. */
  orderRead:    { limit: 60,  windowMs: 60_000 },
  /** Driving a Pi payment through approve/complete. */
  payment:      { limit: 20,  windowMs: 60_000 },
  /** Anything that writes but is not money. */
  write:        { limit: 30,  windowMs: 60_000 },
} as const
