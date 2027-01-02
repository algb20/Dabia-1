// قواعد العروض والكوبونات — دوالّ نقيّة يستعملها الخادم والواجهة معاً.
export const OFFER_MIN_RATIO = 0.6          // أقصى خصم يطلبه المشتري 40%
export const OFFER_HOURS = 48
export const OFFERS_PER_DAY = 25
export const COUPONS_FREE = 3
export const COUPONS_PLAN = 20
export const COUPON_MAX_PERCENT = 70

export const LIVE_OFFER = ["pending", "countered", "accepted"] as const
export type OfferStatus = "pending" | "countered" | "accepted" | "declined" | "withdrawn" | "expired" | "used"
export type Offer = { id: number; product_id: number; buyer_id: number; seller_id: number; list_price: number; amount: number; message: string | null; status: OfferStatus; expires_at: string; created_at: string }

/** أربع منازل كما في عمود المجموع، فلا يختلف ما يُعرض عمّا يُحصَّل. */
export const round4 = (n: number): number => Number((Math.round((n + Number.EPSILON) * 1e4) / 1e4).toFixed(4))

export function offerProblem(amount: unknown, listPrice: number): string | null {
  const n = Number(amount)
  if (!Number.isFinite(n) || n <= 0) return "Enter a price in Pi."
  if (n >= listPrice) return "Your offer has to be below the listed price."
  if (n + 1e-9 < round4(listPrice * OFFER_MIN_RATIO)) return "Offers can be at most 40% below the listed price."
  return null
}

/** الحالة كما هي الآن: عرض انتهت مهلته منتهٍ وإن لم تُحدَّث صفّته بعد. */
export const offerState = (o: Pick<Offer, "status" | "expires_at">, now = Date.now()): OfferStatus =>
  (LIVE_OFFER as readonly string[]).includes(o.status) && Date.parse(o.expires_at) <= now ? "expired" : o.status

export type Coupon = { id: number; seller_id: number; code: string; percent: number; min_total: number; max_uses: number | null; expires_at: string | null; active: boolean; used?: number }

export const couponCode = (v: unknown): string => String(v ?? "").trim().toUpperCase()

export function couponProblem(c: Coupon | null | undefined, subtotal: number, used: number, now = Date.now()): string | null {
  if (!c || !c.active) return "This coupon does not exist for this store."
  if (c.expires_at && Date.parse(c.expires_at) <= now) return "This coupon has expired."
  if (c.max_uses != null && used >= c.max_uses) return "This coupon has been used up."
  if (subtotal + 1e-9 < Number(c.min_total)) return `This coupon needs an order of at least ${Number(c.min_total)}π.`
  return null
}

export const couponDiscount = (percent: number, subtotal: number): number => round4(subtotal * percent / 100)

export function newCoupon(b: any, now = Date.now()): { row: Omit<Coupon, "id" | "seller_id" | "active" | "used"> } | { error: string } {
  const code = couponCode(b?.code)
  if (!/^[A-Z0-9]{3,16}$/.test(code)) return { error: "Use 3 to 16 letters or numbers for the code." }
  const percent = Number(b?.percent)
  if (!Number.isInteger(percent) || percent < 1 || percent > COUPON_MAX_PERCENT) return { error: `The discount has to be between 1% and ${COUPON_MAX_PERCENT}%.` }
  const min_total = b?.minTotal === "" || b?.minTotal == null ? 0 : Number(b.minTotal)
  if (!Number.isFinite(min_total) || min_total < 0) return { error: "The minimum order is not a valid number." }
  const max_uses = b?.maxUses === "" || b?.maxUses == null ? null : Number(b.maxUses)
  if (max_uses !== null && (!Number.isInteger(max_uses) || max_uses < 1)) return { error: "The number of uses is not valid." }
  const days = b?.days === "" || b?.days == null ? null : Number(b.days)
  if (days !== null && (!Number.isInteger(days) || days < 1 || days > 365)) return { error: "Choose between 1 and 365 days." }
  return { row: { code, percent, min_total, max_uses, expires_at: days ? new Date(now + days * 864e5).toISOString() : null } }
}
