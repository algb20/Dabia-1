// ═══════════════════════════════════════════════════════════════════════════
// الدفع كلّه من جهة الخادم: التسعير قبل التحصيل، ثم الوفاء بما دُفع لأجله.
//
// What a payment is for is written down BEFORE Pi is told to take the money
// (payment_intents): the product, the locked price, the delivery address, or
// the plan. Everything after that reads the saved row, so a browser that
// closes half way through loses nothing — the next visit or the daily job
// finishes the same payment from the same row.
//
// Server only: uses the service-role client and the Pi key.
// ═══════════════════════════════════════════════════════════════════════════
import type { SupabaseClient } from "@supabase/supabase-js"
import { AMOUNT_EPSILON, approvePiPayment, cancelPiPayment, completePiPayment, getPiPayment, type PiPayment } from "@/lib/dabia/pi-platform"
import { isDemoListing } from "@/lib/dabia/catalogue"
import { setUserAccountTypeAdmin, TIER_TO_ACCOUNT_TYPE } from "@/lib/dabia/db/admin"
import { notify, pi } from "@/lib/dabia/notify"
import { couponCode, couponDiscount, couponProblem, offerState, round4, type Coupon, type Offer } from "@/lib/dabia/offers"
import { isMonths, isTier, planProblem, planTotal, PLANS, type PlanTier } from "@/lib/dabia/plans"

export type Refusal = { ok: false; status: number; error: string }
const no = (status: number, error: string): Refusal => ({ ok: false, status, error })
const NOT_CHARGED = "You have not been charged."

// ── التسعير ─────────────────────────────────────────────────────────────────
export type OrderRequest = { productId?: unknown; quantity?: unknown; offerId?: unknown; coupon?: unknown }
export type OrderQuote = {
  ok: true; productId: number; quantity: number; unitPrice: number; subtotal: number; discount: number; total: number
  offerId: number | null; couponId: number | null
  product: { name: string; image: string | null; seller_user_id: number | null; seller_name: string | null }
}

/** كل ما كان يُفحص بعد الدفع يُفحص هنا، حيث الرفض لا يكلّف المشتري شيئاً. */
export async function quoteOrder(admin: SupabaseClient, buyerId: number, r: OrderRequest): Promise<OrderQuote | Refusal> {
  const quantity = Number(r.quantity ?? 1)
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 999) return no(400, "Choose a quantity between 1 and 999.")

  const { data: p } = await admin.from("products")
    .select("id, name, image, price, active, stock, seller_user_id, seller_name").eq("id", Number(r.productId)).maybeSingle()
  if (!p) return no(404, `This product no longer exists. ${NOT_CHARGED}`)
  if (p.active === false) return no(409, `This listing is no longer available. ${NOT_CHARGED}`)
  if (isDemoListing(p.seller_user_id, p.seller_name)) return no(409, `This is a demo product and cannot be bought. ${NOT_CHARGED}`)
  if (p.seller_user_id == null) return no(409, `This listing has no seller account to pay. ${NOT_CHARGED}`)
  if (Number(p.seller_user_id) === buyerId) return no(409, `You cannot buy your own listing. ${NOT_CHARGED}`)

  const price = Number(p.price)
  if (!Number.isFinite(price) || price <= 0) return no(409, `This listing has no price. ${NOT_CHARGED}`)
  // null يعني أنّ البائع لا يتتبّع المخزون، لا أنّه صفر.
  if (p.stock != null && Number(p.stock) < quantity)
    return no(409, Number(p.stock) <= 0 ? `This item is out of stock. ${NOT_CHARGED}` : `Only ${p.stock} left in stock. ${NOT_CHARGED}`)

  const { data: store } = await admin.from("store_settings").select("paused_until").eq("seller_id", p.seller_user_id).maybeSingle()
  if (store?.paused_until && Date.parse(store.paused_until) > Date.now())
    return no(409, `This store is on a break until ${String(store.paused_until).slice(0, 10)}. ${NOT_CHARGED}`)

  let unitPrice = price, discount = 0, offerId: number | null = null, couponId: number | null = null
  if (r.offerId != null && r.offerId !== "") {
    const { data: o } = await admin.from("product_offers").select("*").eq("id", Number(r.offerId)).maybeSingle<Offer>()
    if (!o || Number(o.buyer_id) !== buyerId || Number(o.product_id) !== Number(p.id)) return no(404, `This offer was not found. ${NOT_CHARGED}`)
    if (offerState(o) !== "accepted") return no(409, `This offer is no longer valid. ${NOT_CHARGED}`)
    if (quantity !== 1) return no(409, `An accepted offer covers one item. ${NOT_CHARGED}`)
    // لا يدفع المشتري أكثر من السعر المعروض إن انخفض بعد قبول العرض.
    unitPrice = Math.min(Number(o.amount), price)
    offerId = Number(o.id)
  }

  const subtotal = round4(unitPrice * quantity)
  const code = couponCode(r.coupon)
  if (code) {
    if (offerId) return no(409, "A coupon cannot be added to an accepted offer.")
    const { data: c } = await admin.from("seller_coupons").select("*").eq("seller_id", p.seller_user_id).eq("code", code).maybeSingle<Coupon>()
    const problem = couponProblem(c, subtotal, c ? await couponUses(admin, c.id) : 0)
    if (problem) return no(409, problem)
    discount = couponDiscount(c!.percent, subtotal)
    couponId = Number(c!.id)
  }
  const total = round4(subtotal - discount)
  if (total <= 0) return no(409, "The total has to be more than zero.")
  return {
    ok: true, productId: Number(p.id), quantity, unitPrice, subtotal, discount, total, offerId, couponId,
    product: { name: p.name, image: p.image, seller_user_id: p.seller_user_id, seller_name: p.seller_name },
  }
}

/** المستعمَل فعلاً + دفعات جارية الآن، حتى لا يتجاوز متسابقان حدّ الكوبون. */
export async function couponUses(admin: SupabaseClient, couponId: number): Promise<number> {
  const recent = new Date(Date.now() - 30 * 60_000).toISOString()
  const { count } = await admin.from("payment_intents").select("pi_payment_id", { count: "exact", head: true })
    .eq("coupon_id", couponId).or(`status.eq.fulfilled,and(status.eq.open,created_at.gt.${recent})`)
  return count ?? 0
}

export type CurrentPlan = { tier: PlanTier; expires_at: string; activated_at?: string; paid_in_pi?: number }
export async function currentPlan(admin: SupabaseClient, userId: number): Promise<CurrentPlan | null> {
  const { data } = await admin.from("subscriptions").select("tier, expires_at, activated_at, paid_in_pi").eq("user_id", userId).maybeSingle<CurrentPlan>()
  return data && Date.parse(data.expires_at) > Date.now() ? data : null
}

export async function quotePlan(admin: SupabaseClient, userId: number, r: { tier?: unknown; months?: unknown }): Promise<{ ok: true; tier: PlanTier; months: number; total: number } | Refusal> {
  const months = Number(r.months ?? 1)
  if (!isTier(r.tier) || !isMonths(months)) return no(400, "Choose a plan and a period.")
  const { data: brand } = await admin.from("brand_applications").select("status").eq("user_id", userId).maybeSingle()
  const problem = planProblem(await currentPlan(admin, userId), r.tier, brand?.status === "approved")
  if (problem) return no(409, `${problem} ${NOT_CHARGED}`)
  return { ok: true, tier: r.tier, months, total: planTotal(r.tier, months) }
}

// ── بيانات التوصيل ──────────────────────────────────────────────────────────
const SHIP = { recipient_name: 80, recipient_phone: 30, ship_country: 60, ship_city: 80, ship_address: 200, ship_postal: 20 } as const
export function cleanShipping(v: any): Record<string, string> | Refusal {
  const out: Record<string, string> = {}
  for (const [k, max] of Object.entries(SHIP)) out[k] = String(v?.[k] ?? "").replace(/\s+/g, " ").trim().slice(0, max)
  if (Object.entries(out).some(([k, x]) => !x && k !== "ship_postal")) return no(400, `Fill in the delivery details first. ${NOT_CHARGED}`)
  out.shipping_address = `${out.recipient_name}, ${out.ship_address}, ${out.ship_city}, ${out.ship_country}${out.ship_postal ? " " + out.ship_postal : ""} — ${out.recipient_phone}`
  return out
}

// ── قبل التحصيل ─────────────────────────────────────────────────────────────
export type Intent = {
  pi_payment_id: string; kind: "order" | "subscription"; user_id: number; pi_uid: string | null; amount: number
  status: "open" | "fulfilled" | "cancelled" | "failed"; txid: string | null; product_id: number | null; quantity: number | null
  unit_price: number | null; discount: number; offer_id: number | null; coupon_id: number | null; details: Record<string, any>
  tier: PlanTier | null; months: number | null; order_id: number | null; period_end: string | null; created_at: string; fulfilled_at: string | null
}
const readIntent = async (admin: SupabaseClient, id: string): Promise<Intent | null> => {
  const { data, error } = await admin.from("payment_intents").select("*").eq("pi_payment_id", id).maybeSingle<Intent>()
  if (error) throw new Error("Could not read the payment record")
  return data
}

export async function approveIntent(
  admin: SupabaseClient, payment: PiPayment, userId: number, body: { order?: any; plan?: any },
): Promise<{ ok: true } | Refusal> {
  const existing = await readIntent(admin, payment.identifier)
  // Pi يعيد الطلب كل بضع ثوانٍ عند انقطاع الردّ: ما حُفظ أوّلاً هو المعتمد.
  if (!existing) {
    let row: Partial<Intent>, total: number
    if (body.plan) {
      const q = await quotePlan(admin, userId, body.plan)
      if (!q.ok) return q
      total = q.total
      row = { kind: "subscription", tier: q.tier, months: q.months }
    } else if (body.order) {
      const ship = cleanShipping(body.order.shipping)
      if (typeof ship.ok === "boolean") return ship as Refusal
      const q = await quoteOrder(admin, userId, body.order)
      if (!q.ok) return q
      total = q.total
      row = {
        kind: "order", product_id: q.productId, quantity: q.quantity, unit_price: q.unitPrice, discount: q.discount,
        offer_id: q.offerId, coupon_id: q.couponId, details: { shipping: ship, product: q.product },
      }
    } else return no(400, `Reload Dabia and try again. ${NOT_CHARGED}`)

    if (Math.abs(Number(payment.amount) - total) > AMOUNT_EPSILON)
      return no(422, `The price is now ${total}π. Check it and try again. ${NOT_CHARGED}`)

    const { error } = await admin.from("payment_intents")
      .insert({ ...row, pi_payment_id: payment.identifier, user_id: userId, pi_uid: payment.user_uid, amount: total })
    // 23505: طلب مكرّر سبقنا بالصفّ نفسه.
    if (error && error.code !== "23505") return no(503, `Checkout is not open yet. ${NOT_CHARGED}`)
  } else if (Number(existing.user_id) !== userId || existing.status !== "open") {
    return no(409, `This payment cannot be used again. ${NOT_CHARGED}`)
  }

  if (payment.status?.developer_approved) return { ok: true }
  const { ok } = await approvePiPayment(payment.identifier)
  return ok ? { ok: true } : no(502, `Pi did not accept the payment. ${NOT_CHARGED}`)
}

// ── بعد التحصيل ─────────────────────────────────────────────────────────────
export type Fulfilled = { ok: true; kind: "order" | "subscription" | "none"; order?: any; periodEnd?: string; tier?: PlanTier }

export async function completeIntent(admin: SupabaseClient, payment: PiPayment, txidFromClient?: string): Promise<Fulfilled | Refusal> {
  const id = payment.identifier
  const txid = payment.transaction?.txid || txidFromClient || ""
  if (!txid) return no(409, "Pi has not recorded this payment yet.")
  if (!payment.status?.developer_approved) return no(409, "This payment was not approved by Dabia.")

  if (!payment.status?.developer_completed) {
    const done = await completePiPayment(id, txid)
    // قد يكون طلب آخر أكملها في اللحظة نفسها؛ الحكم لما تقوله Pi لا لردّنا.
    if (!done.ok && !(await getPiPayment(id))?.status?.developer_completed)
      return no(502, "Pi could not confirm this payment yet. Dabia will finish it automatically.")
  }
  // سجلّ المال الوارد يُكتب أوّلاً، فلا تختفي دفعة إن تعثّر ما بعدها.
  await admin.from("pi_payments_in").upsert(
    { pi_payment_id: id, pi_uid: payment.user_uid ?? null, amount: Number(payment.amount) || null, txid }, { onConflict: "pi_payment_id" })

  const intent = await readIntent(admin, id)
  if (!intent) return { ok: true, kind: "none" }
  return fulfil(admin, { ...intent, txid })
}

async function fulfil(admin: SupabaseClient, i: Intent): Promise<Fulfilled | Refusal> {
  if (i.kind === "subscription") {
    if (i.status === "fulfilled") return { ok: true, kind: "subscription", tier: i.tier!, periodEnd: i.period_end ?? undefined }
    await admin.from("payment_intents").update({ txid: i.txid }).eq("pi_payment_id", i.pi_payment_id)
    const prices = { pro: PLANS.pro.price, enterprise: PLANS.enterprise.price }
    const { data, error } = await admin.rpc("apply_subscription", { p_payment: i.pi_payment_id, p_prices: prices })
    if (error || !data) return later(admin, i, error?.message)
    await setUserAccountTypeAdmin(admin, String(i.user_id), TIER_TO_ACCOUNT_TYPE[i.tier!])
    await notify(admin, {
      userId: i.user_id, kind: "payment", link: "/payments", title: "Your plan is active",
      body: `${PLANS[i.tier!].name} is paid until ${String(data).slice(0, 10)}. It does not renew by itself.`,
    })
    return { ok: true, kind: "subscription", tier: i.tier!, periodEnd: String(data) }
  }

  const find = async () => (await admin.from("orders").select("*").eq("pi_payment_id", i.pi_payment_id).maybeSingle()).data
  let order = await find(), fresh = false
  if (!order) {
    const { shipping = {}, product = {} } = i.details
    const { data, error } = await admin.from("orders").insert({
      user_id: i.user_id, product_id: i.product_id, quantity: i.quantity, unit_price: i.unit_price, discount: i.discount, total_price: i.amount,
      product_name: product.name, product_image: product.image, seller_user_id: product.seller_user_id, seller_name: product.seller_name,
      ...shipping, pi_payment_id: i.pi_payment_id, pi_tx_id: i.txid, status: "confirmed", escrow_status: "held",
    }).select().single()
    // الفهرس الفريد على pi_payment_id يضمن طلباً واحداً للدفعة ولو تزامن طلبان.
    if (error?.code === "23505") order = await find()
    else if (!error) { order = data; fresh = true }
    if (!order) return later(admin, i, error?.message)
  }
  await admin.from("payment_intents")
    .update({ status: "fulfilled", txid: i.txid, order_id: order.id, fulfilled_at: i.fulfilled_at ?? new Date().toISOString(), failure: null })
    .eq("pi_payment_id", i.pi_payment_id)
  if (fresh) {
    if (i.offer_id) await admin.from("product_offers").update({ status: "used", updated_at: new Date().toISOString() }).eq("id", i.offer_id)
    await notify(admin, {
      userId: order.seller_user_id, kind: "order", link: "/orders/seller", title: "New paid order",
      body: `"${order.product_name}" ×${order.quantity}. ${pi(order.total_price)} is held until the buyer confirms delivery. Ship within 10 days.`,
    })
    await notify(admin, {
      userId: order.user_id, kind: "order", link: "/orders", title: "Order placed",
      body: `${pi(order.total_price)} for "${order.product_name}" is held safely until you confirm it arrived.`,
    })
  }
  return { ok: true, kind: "order", order }
}

// دُفع المبلغ ولم يُحفظ ما يقابله: يبقى مفتوحاً، وتُكمله الزيارة التالية أو المهمّة اليومية.
async function later(admin: SupabaseClient, i: Intent, why?: string): Promise<Refusal> {
  await admin.from("payment_intents").update({ failure: (why ?? "unknown").slice(0, 300), txid: i.txid }).eq("pi_payment_id", i.pi_payment_id)
  return no(503, `Your payment arrived and is safe. Dabia is still saving it and will finish by itself. Reference: ${i.pi_payment_id}`)
}

// ── استكمال دفعة انقطعت ─────────────────────────────────────────────────────
/** حركة على السلسلة ← تُكمَل وتُنفَّذ. بلا حركة ← تُلغى، فلا تحجب الدفعة التالية. */
export async function settleUnfinished(admin: SupabaseClient, payment: PiPayment): Promise<(Fulfilled & { cancelled?: boolean }) | Refusal> {
  const id = payment.identifier
  const s = payment.status ?? {}
  const close = async () => {
    await admin.from("payment_intents").update({ status: "cancelled" }).eq("pi_payment_id", id).eq("status", "open")
    return { ok: true as const, kind: "none" as const, cancelled: true }
  }
  if (payment.transaction?.txid) return completeIntent(admin, payment)
  if (s.cancelled || s.user_cancelled) return close()
  if (s.developer_completed) return no(409, "This payment is already settled.")
  const { ok } = await cancelPiPayment(id)
  return ok ? close() : no(502, "Pi could not close the earlier payment yet. Try again in a minute.")
}

/** المهمّة اليومية: ما بقي مفتوحاً أكثر من نصف ساعة. */
export async function sweepIntents(admin: SupabaseClient): Promise<{ finished: number; cancelled: number; waiting: number }> {
  const out = { finished: 0, cancelled: 0, waiting: 0 }
  const { data } = await admin.from("payment_intents").select("pi_payment_id").eq("status", "open")
    .lt("created_at", new Date(Date.now() - 30 * 60_000).toISOString()).order("created_at", { ascending: true }).limit(25)
  const until = Date.now() + 12_000   // ما بقي يُكمله التشغيل التالي، وبعده يأتي صرف المستحقّات
  for (const { pi_payment_id } of data ?? []) {
    if (Date.now() > until) { out.waiting++; continue }
    try {
      const payment = await getPiPayment(pi_payment_id)
      const r = payment ? await settleUnfinished(admin, payment) : null
      if (!r?.ok) out.waiting++
      else if (r.cancelled) out.cancelled++
      else out.finished++
    } catch { out.waiting++ }
  }
  return out
}

/** شارة انتهت مدّتها تُنزع، ومن بقي له بين يومين وثلاثة يُذكَّر (المهمّة يومية فيُذكَّر مرّة). */
export async function sweepPlans(admin: SupabaseClient, now = Date.now()): Promise<{ ended: number; reminded: number }> {
  const at = (d: number) => new Date(now + d * 864e5).toISOString()
  const { data: gone } = await admin.from("subscriptions").select("user_id, tier, expires_at").lt("expires_at", at(0)).gt("expires_at", at(-30))
  let ended = 0
  for (const s of gone ?? []) {
    const { data } = await admin.from("users").update({ account_type: "standard" }).eq("id", s.user_id).neq("account_type", "standard").select("id")
    if (!data?.length) continue
    ended++
    await notify(admin, { userId: s.user_id, kind: "payment", link: "/?tab=business", title: "Your plan has ended", body: `${PLANS[s.tier as PlanTier]?.name ?? "Your plan"} ended. Your store and products stay as they are, without the badge.` })
  }
  const { data: soon } = await admin.from("subscriptions").select("user_id, tier, expires_at").gt("expires_at", at(2)).lte("expires_at", at(3))
  for (const s of soon ?? [])
    await notify(admin, { userId: s.user_id, kind: "payment", link: "/?tab=business", title: "Your plan ends in 3 days", body: `${PLANS[s.tier as PlanTier]?.name ?? "Your plan"} is paid until ${String(s.expires_at).slice(0, 10)}. Renew any time before that to keep your badge. Time left is added on top.` })
  return { ended, reminded: soon?.length ?? 0 }
}
