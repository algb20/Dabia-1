// الباقات: مصدر واحد للسعر والمزايا، يقرؤه الخادم والواجهة معاً.
//
// Pi subscription contracts run on Testnet only, so a plan on Mainnet is a
// one-off payment for a fixed period. Nothing renews by itself, and the screen
// says so. Every feature listed here is something the app really does.

export type PlanTier = "pro" | "enterprise"

export const PLAN_MONTHS = [1, 3, 12] as const

export const PLANS: Record<PlanTier, { name: string; price: number; features: string[] }> = {
  pro: {
    name: "Premium Seller",
    price: 49,
    features: [
      "Gold Premium badge on your products and posts",
      "Your products rank higher in the smart feed",
      "Store insights: views, conversion, best sellers and repeat buyers",
      "Up to 20 active coupons instead of 3",
    ],
  },
  enterprise: {
    name: "Official Brand",
    price: 199,
    features: [
      "Blue Official badge after we review your brand",
      "The highest boost in the smart feed",
      "Everything in Premium Seller",
    ],
  },
}

export const isTier = (v: unknown): v is PlanTier => v === "pro" || v === "enterprise"
export const isMonths = (v: unknown): v is (typeof PLAN_MONTHS)[number] => (PLAN_MONTHS as readonly unknown[]).includes(v)
export const planTotal = (tier: PlanTier, months: number): number => PLANS[tier].price * months

/** النظير في القاعدة: apply_subscription. الواجهة تعرض به التاريخ قبل الدفع. */
export function planEnd(current: { tier: PlanTier; expires_at: string } | null, tier: PlanTier, months: number, now = Date.now()): Date {
  const left = current ? Date.parse(current.expires_at) - now : 0
  const end = new Date(now + (left > 0 ? left * (PLANS[current!.tier].price / PLANS[tier].price) : 0))
  const day = end.getUTCDate()
  end.setUTCMonth(end.getUTCMonth() + months)
  if (end.getUTCDate() !== day) end.setUTCDate(0)   // 31 يناير + شهر = آخر فبراير، كما في Postgres
  return end
}

/** سبب رفض الباقة، أو null. */
export function planProblem(current: { tier: PlanTier; expires_at: string } | null, tier: PlanTier, brandApproved: boolean, now = Date.now()): string | null {
  if (tier === "enterprise" && !brandApproved) return "Official Brand needs an approved application first."
  if (tier === "pro" && current?.tier === "enterprise" && Date.parse(current.expires_at) > now)
    return "Your Official Brand plan already includes Premium. You can switch when it ends."
  return null
}
