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
// ── طبقتان، لأن طبقة واحدة لم تكن تكفي ──────────────────────────────────────
// This started as an in-process counter. It passed locally — 20 requests
// through, the 21st refused — and then did nothing at all in production: 25
// calls in a row all got through, because Vercel spread them across lambda
// instances and each one counted from zero. A limiter that works on one
// machine and not on the platform it ships to is not a limiter.
//
// So there are two now:
//
//   1. المحلّي — an in-process map. Free, instant, and catches a tight loop
//      that happens to land on one warm instance.
//   2. المشترك — a Postgres counter (dabia_rate_limit in
//      db/trust-and-escrow.sql) incremented under the row lock that
//      ON CONFLICT DO UPDATE takes, so every instance shares one count.
//
// The shared one is the real limit; the local one keeps the obvious abuse
// from reaching the database at all. If the function is not installed yet,
// the shared check reports that and the local one still applies — degraded,
// and said out loud rather than assumed.
//
// Neither is load-bearing for correctness: the payment check, the unique
// index on pi_payment_id and the compare-and-set on escrow do not depend on
// any of this.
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

/**
 * The shared counter. One row per key, incremented inside the row lock that
 * ON CONFLICT DO UPDATE takes, so instances cannot race past each other the
 * way the in-process map lets them.
 *
 * Returns `null` when the function is not installed or the call fails. The
 * caller treats that as "unknown, allow" and leans on the local limiter —
 * refusing real buyers because a migration has not run yet would be a worse
 * failure than the one this guards against.
 */
export async function sharedRateLimit(
  admin: { rpc: (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: unknown }> } | null,
  key: string,
  limit: number,
  windowMs: number,
): Promise<RateVerdict | null> {
  if (!admin) return null
  try {
    const { data, error } = await admin.rpc("dabia_rate_limit", {
      p_key: key,
      p_limit: limit,
      p_window_seconds: Math.max(1, Math.round(windowMs / 1000)),
    })
    if (error || !data) return null
    const row: any = Array.isArray(data) ? data[0] : data
    if (!row || typeof row.allowed !== "boolean") return null
    return row.allowed ? { ok: true } : { ok: false, retryAfter: Number(row.retry_after) || 60 }
  } catch {
    return null
  }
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
