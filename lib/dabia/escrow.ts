// ═══════════════════════════════════════════════════════════════════════════
// مُهَل الضمان — متى يُحسم المال من تلقاء نفسه
//
// ── لماذا ─────────────────────────────────────────────────────────────────
// The escrow had states and triggers and no deadlines, which left two
// deadlocks that never resolve on their own:
//
//   1. A buyer who never presses "confirm received" — because they forgot,
//      lost interest, or stopped using the app — means the seller is never
//      paid. Not late: never. The seller shipped a real item and the money
//      sits in escrow permanently. Every honest seller carries that risk on
//      every sale, which is a reason not to sell here.
//
//   2. A seller who takes payment and never ships leaves the buyer's money
//      held with no way back except opening a dispute the seller can simply
//      disagree with. Doing nothing costs the seller nothing.
//
// Deadlines close both. They are also what makes the promise on the product
// page true in the bad cases, not just the good one: "your payment is held
// until you confirm" is only protection if something happens when nobody
// confirms anything.
//
// ── المصدر ────────────────────────────────────────────────────────────────
// Everything here is derived from columns the orders table already has —
// created_at and status_history — so the rules work immediately and need no
// migration. status_history is the seller's own record of what they did and
// when; the clock starts from their entry, not from a field we could set
// independently of it.
// ═══════════════════════════════════════════════════════════════════════════

/** كل مهلة بالأيام. أرقام مُحافِظة: الخطأ فيها يجب أن يميل لصالح المشتري. */
export const ESCROW_DAYS = {
  /**
   * After the seller marks an order delivered, the buyer has this long to
   * confirm or dispute. Then it releases. Seven days is long enough to
   * notice a parcel arrived and short enough that an honest seller is not
   * financing the platform.
   */
  confirmWindow: 7,
  /**
   * If the seller has not shipped by this point, the buyer is refunded.
   * Ten days is generous for dispatch — it is not a delivery estimate, only
   * the point past which nothing has visibly happened at all.
   */
  shipWindow: 10,
} as const

export interface StatusEvent { status: string; at: string }

/** الحالات التي تعني أنّ البائع شحن فعلاً. */
const SHIPPED_STATES = new Set(["shipped", "in_transit", "out_for_delivery", "delivered"])

function parse(at: string | null | undefined): number | null {
  if (!at) return null
  const t = Date.parse(at)
  return Number.isFinite(t) ? t : null
}

/** أوّل لحظة بلغ فيها الطلب حالةً ما. الأوّل لا الأخير: لا يُمدّد بإعادة الضبط. */
export function firstReached(history: StatusEvent[] | null | undefined, status: string): number | null {
  if (!Array.isArray(history)) return null
  let earliest: number | null = null
  for (const e of history) {
    if (e?.status !== status) continue
    const t = parse(e.at)
    if (t !== null && (earliest === null || t < earliest)) earliest = t
  }
  return earliest
}

export function hasShipped(history: StatusEvent[] | null | undefined): boolean {
  if (!Array.isArray(history)) return false
  return history.some((e) => SHIPPED_STATES.has(e?.status))
}

export type EscrowVerdict =
  | { action: "hold";    reason: string; dueAt: number | null }
  | { action: "release"; reason: string; dueAt: number }
  | { action: "refund";  reason: string; dueAt: number }

/**
 * ماذا يجب أن يحدث لهذا الطلب الآن.
 *
 * Pure, so the rules can be tested without a database. The caller supplies
 * `now` rather than reading the clock here, for the same reason.
 */
export function escrowVerdict(order: {
  escrow_status?: string | null
  status?: string | null
  created_at?: string | null
  status_history?: StatusEvent[] | null
  has_open_dispute?: boolean
}, now: number): EscrowVerdict {
  // Only money that is actually held can move.
  if (order.escrow_status !== "held") {
    return { action: "hold", reason: `escrow is ${order.escrow_status ?? "unset"}`, dueAt: null }
  }

  // A dispute freezes everything, including the clocks. Otherwise a buyer
  // who raises a dispute on day 6 would watch it auto-release on day 7 while
  // they waited for an answer — the deadline would defeat the protection it
  // is supposed to support.
  if (order.has_open_dispute) {
    return { action: "hold", reason: "a dispute is open", dueAt: null }
  }

  const delivered = firstReached(order.status_history, "delivered")
  if (delivered !== null) {
    const dueAt = delivered + ESCROW_DAYS.confirmWindow * 86_400_000
    return now >= dueAt
      ? { action: "release", reason: `delivered ${ESCROW_DAYS.confirmWindow}+ days ago and not disputed`, dueAt }
      : { action: "hold", reason: "within the buyer's confirmation window", dueAt }
  }

  // Not delivered. If the seller has not even shipped, the buyer's money
  // should not sit here indefinitely.
  if (!hasShipped(order.status_history)) {
    const placed = parse(order.created_at)
    if (placed === null) return { action: "hold", reason: "no order date to measure from", dueAt: null }
    const dueAt = placed + ESCROW_DAYS.shipWindow * 86_400_000
    return now >= dueAt
      ? { action: "refund", reason: `not shipped within ${ESCROW_DAYS.shipWindow} days`, dueAt }
      : { action: "hold", reason: "within the seller's dispatch window", dueAt }
  }

  // Shipped but not yet marked delivered. Deliberately no deadline: a parcel
  // in transit has no reliable arrival time, and guessing one would either
  // pay sellers for undelivered goods or refund buyers who are about to
  // receive theirs. The buyer can still confirm early or open a dispute.
  return { action: "hold", reason: "shipped, awaiting delivery", dueAt: null }
}

/** نصّ قصير للواجهة: ما الذي ينتظره هذا الطلب، ومتى. */
export function escrowCountdown(v: EscrowVerdict, now: number): string | null {
  if (v.dueAt === null) return null
  const days = Math.ceil((v.dueAt - now) / 86_400_000)
  if (days <= 0) return "due now"
  return days === 1 ? "1 day left" : `${days} days left`
}
