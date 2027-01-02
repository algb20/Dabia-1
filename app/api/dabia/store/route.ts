// ═══════════════════════════════════════════════════════════════════════════
// أدوات المتجر والمشتري: العروض، الكوبونات، استراحة المتجر، الإحصاءات،
// البحوث المحفوظة، طلب العلامة الرسمية، وسجلّ المدفوعات.
//
// Identity comes from the verified token, never from the body, and every query
// below is scoped to it. The tables are closed to the browser.
// ═══════════════════════════════════════════════════════════════════════════
import { NextRequest, NextResponse } from "next/server"
import { getAdminClient } from "@/lib/dabia/db/admin"
import { resolveUserId } from "@/lib/dabia/db/resolve-user"
import { isDemoListing } from "@/lib/dabia/catalogue"
import { couponUses, currentPlan } from "@/lib/dabia/checkout"
import { basics, details } from "@/lib/dabia/insights"
import { notify, pi } from "@/lib/dabia/notify"
import { COUPONS_FREE, COUPONS_PLAN, LIVE_OFFER, OFFER_HOURS, OFFERS_PER_DAY, newCoupon, offerProblem, offerState, round4, type Coupon, type Offer } from "@/lib/dabia/offers"
import { callerKey, rateLimit, sharedRateLimit, tooMany, LIMITS } from "@/lib/dabia/rate-limit"
import { canSell, ruleProblem } from "@/lib/dabia/seller-rules"

const ok = (v: object) => NextResponse.json({ ok: true, ...v })
const fail = (status: number, error: string) => NextResponse.json({ ok: false, error }, { status })
const TRY_LATER = "Could not save this. Please try again."
const inHours = (h: number) => new Date(Date.now() + h * 36e5).toISOString()
const text = (v: unknown, max: number) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max)

export async function POST(req: NextRequest) {
  const key = `store:${callerKey(req)}`
  const gate = rateLimit(key, LIMITS.orderRead.limit, LIMITS.orderRead.windowMs)
  if (!gate.ok) return tooMany(gate.retryAfter)
  const admin = getAdminClient()
  if (!admin) return fail(503, "Not configured")
  const id = await resolveUserId(req, admin)
  if (!id) return fail(401, "Sign in with Pi again, then retry.")
  const me = Number(id)
  const b = await req.json().catch(() => ({}) as any)
  const action = String(b?.action ?? "")

  if (!/^(offers|offerFor|coupons|settings|insights|searches|brand|payments)$/.test(action)) {
    const wkey = `store-write:${me}`
    const w = rateLimit(wkey, LIMITS.write.limit, LIMITS.write.windowMs)
    if (!w.ok) return tooMany(w.retryAfter)
    const s = await sharedRateLimit(admin as any, wkey, LIMITS.write.limit, LIMITS.write.windowMs)
    if (s && !s.ok) return tooMany(s.retryAfter)
  }

  const seller = async () => canSell((await admin.from("users").select("role, status").eq("id", me).maybeSingle()).data)
  const nameOf = async (uid: number) => (await admin.from("users").select("username").eq("id", uid).maybeSingle()).data?.username ?? "A buyer"

  switch (action) {
    // ── العروض ───────────────────────────────────────────────────────────
    case "offers": {
      const { data } = await admin.from("product_offers").select("*").or(`buyer_id.eq.${me},seller_id.eq.${me}`)
        .order("created_at", { ascending: false }).limit(100).returns<Offer[]>()
      const list = data ?? []
      const [{ data: products }, { data: users }] = list.length ? await Promise.all([
        admin.from("products").select("id, name, image, price").in("id", [...new Set(list.map((o) => o.product_id))]),
        admin.from("users").select("id, username").in("id", [...new Set(list.map((o) => o.buyer_id))]),
      ]) : [{ data: [] as any[] }, { data: [] as any[] }]
      return ok({ me, offers: list.map((o) => ({
        ...o, status: offerState(o),
        product: products?.find((p) => Number(p.id) === Number(o.product_id)) ?? null,
        buyer: users?.find((u) => Number(u.id) === Number(o.buyer_id))?.username ?? "",
      })) })
    }

    // عرض المشتري الجاري على منتج بعينه، وهل يقبل متجره العروض.
    case "offerFor": {
      const { data: p } = await admin.from("products").select("seller_user_id, seller_name").eq("id", Number(b.productId)).maybeSingle()
      if (!p?.seller_user_id) return ok({ offer: null, offersOn: false })
      const [{ data: o }, { data: s }] = await Promise.all([
        admin.from("product_offers").select("*").eq("product_id", Number(b.productId)).eq("buyer_id", me).in("status", [...LIVE_OFFER]).maybeSingle<Offer>(),
        admin.from("store_settings").select("offers_on").eq("seller_id", p.seller_user_id).maybeSingle(),
      ])
      return ok({ offer: o && offerState(o) !== "expired" ? o : null, offersOn: s?.offers_on !== false })
    }

    case "offerCreate": {
      const { data: p } = await admin.from("products").select("id, name, price, active, stock, seller_user_id, seller_name").eq("id", Number(b.productId)).maybeSingle()
      if (!p || p.active === false) return fail(404, "This listing is no longer available.")
      if (p.seller_user_id == null || isDemoListing(p.seller_user_id, p.seller_name)) return fail(409, "This is a demo product and cannot be bought.")
      if (Number(p.seller_user_id) === me) return fail(409, "You cannot make an offer on your own listing.")
      if (p.stock != null && Number(p.stock) < 1) return fail(409, "This item is out of stock.")
      const bad = offerProblem(b.amount, Number(p.price)) ?? (b.message ? ruleProblem(String(b.message)) : null)
      if (bad) return fail(400, bad)
      const { data: s } = await admin.from("store_settings").select("offers_on, paused_until").eq("seller_id", p.seller_user_id).maybeSingle()
      if (s?.offers_on === false) return fail(409, "This store does not take offers.")
      if (s?.paused_until && Date.parse(s.paused_until) > Date.now()) return fail(409, "This store is on a break right now.")
      const { count } = await admin.from("product_offers").select("id", { count: "exact", head: true }).eq("buyer_id", me).gt("created_at", inHours(-24))
      if ((count ?? 0) >= OFFERS_PER_DAY) return fail(429, `You can make ${OFFERS_PER_DAY} offers a day. Try again tomorrow.`)

      // العروض المنتهية تُخلي مكانها قبل الفهرس الفريد «عرض حيّ واحد لكل منتج».
      await admin.from("product_offers").update({ status: "expired", updated_at: inHours(0) }).eq("product_id", p.id).eq("buyer_id", me).in("status", [...LIVE_OFFER]).lt("expires_at", inHours(0))
      const { data, error } = await admin.from("product_offers").insert({
        product_id: p.id, buyer_id: me, seller_id: p.seller_user_id, list_price: p.price, amount: round4(Number(b.amount)),
        message: text(b.message, 200) || null, expires_at: inHours(OFFER_HOURS),
      }).select().single()
      if (error) return fail(error.code === "23505" ? 409 : 502, error.code === "23505" ? "You already have an open offer on this product." : TRY_LATER)
      await notify(admin, { userId: p.seller_user_id, kind: "deal", link: "/offers", title: `New offer: ${pi(data.amount)}`, body: `${await nameOf(me)} offered ${pi(data.amount)} for "${p.name}" (listed at ${pi(p.price)}). Answer within 48 hours.` })
      return ok({ offer: data })
    }

    case "offerAnswer": {
      const { data: o } = await admin.from("product_offers").select("*").eq("id", Number(b.offerId)).maybeSingle<Offer>()
      const mine = o && (Number(o.seller_id) === me ? "seller" : Number(o.buyer_id) === me ? "buyer" : null)
      if (!o || !mine) return fail(404, "This offer was not found.")
      const state = offerState(o), answer = String(b.answer ?? "")
      // الطرف الذي عليه الردّ وحده يقبل أو يرفض. العرض غير ملزم حتى الدفع، فلكلٍّ الانسحاب.
      const turn = (mine === "seller" && state === "pending") || (mine === "buyer" && state === "countered")
      let patch: Partial<Offer> | null = null
      if (answer === "accept" && turn) patch = { status: "accepted", expires_at: inHours(OFFER_HOURS) }
      else if (answer === "decline" && turn) patch = { status: "declined" }
      else if (answer === "withdraw" && (LIVE_OFFER as readonly string[]).includes(state) && (mine === "buyer" || state !== "pending")) patch = { status: "withdrawn" }
      else if (answer === "counter" && mine === "seller" && state === "pending") {
        const n = Number(b.amount)
        if (!Number.isFinite(n) || n <= Number(o.amount) || n > Number(o.list_price)) return fail(400, `Your price has to be above ${pi(o.amount)} and not above ${pi(o.list_price)}.`)
        patch = { status: "countered", amount: round4(n), expires_at: inHours(OFFER_HOURS) }
      }
      if (!patch) return fail(409, state === "expired" ? "This offer has expired." : "This offer was already answered.")
      // مقارنة بالحالة المقروءة: لا يقبل البائع عرضاً سحبه المشتري قبل لحظة.
      const { data: saved } = await admin.from("product_offers").update({ ...patch, updated_at: inHours(0) })
        .eq("id", o.id).eq("status", o.status).select().maybeSingle<Offer>()
      if (!saved) return fail(409, "This offer was already answered.")

      const { data: p } = await admin.from("products").select("name").eq("id", o.product_id).maybeSingle()
      const what = `"${p?.name ?? "the product"}"`
      const msg = patch.status === "accepted" ? [`Offer accepted: ${pi(saved.amount)}`, mine === "seller" ? `Buy ${what} for ${pi(saved.amount)} within 48 hours.` : `The buyer accepted ${pi(saved.amount)} for ${what}.`]
        : patch.status === "countered" ? [`New price from the seller: ${pi(saved.amount)}`, `The seller offers ${what} for ${pi(saved.amount)}. Answer within 48 hours.`]
        : patch.status === "declined" ? ["Offer declined", `The price for ${what} was not accepted.`]
        : ["Offer withdrawn", `The offer on ${what} was withdrawn.`]
      await notify(admin, {
        userId: mine === "seller" ? o.buyer_id : o.seller_id, kind: "deal", title: msg[0], body: msg[1],
        link: patch.status === "accepted" && mine === "seller" ? `/p/${o.product_id}` : "/offers",
      })
      return ok({ offer: saved })
    }

    // ── الكوبونات ────────────────────────────────────────────────────────
    case "coupons": {
      const { data } = await admin.from("seller_coupons").select("*").eq("seller_id", me).order("created_at", { ascending: false }).limit(50).returns<Coupon[]>()
      const plan = await currentPlan(admin, me)
      return ok({ limit: plan ? COUPONS_PLAN : COUPONS_FREE, coupons: await Promise.all((data ?? []).map(async (c) => ({ ...c, used: await couponUses(admin, c.id) }))) })
    }
    case "couponCreate": {
      if (!(await seller())) return fail(403, "Open your store first.")
      const c = newCoupon(b)
      if ("error" in c) return fail(400, c.error)
      const limit = (await currentPlan(admin, me)) ? COUPONS_PLAN : COUPONS_FREE
      const { count } = await admin.from("seller_coupons").select("id", { count: "exact", head: true }).eq("seller_id", me).eq("active", true)
        .or(`expires_at.is.null,expires_at.gt.${inHours(0)}`)
      if ((count ?? 0) >= limit) return fail(409, `You can have ${limit} active coupons. Delete one first.`)
      const { data, error } = await admin.from("seller_coupons").insert({ ...c.row, seller_id: me }).select().single()
      if (error) return fail(error.code === "23505" ? 409 : 502, error.code === "23505" ? "You already used this code. Choose another one." : TRY_LATER)
      return ok({ coupon: { ...data, used: 0 } })
    }
    case "couponDelete": {
      const { error } = await admin.from("seller_coupons").delete().eq("id", Number(b.couponId)).eq("seller_id", me)
      return error ? fail(502, TRY_LATER) : ok({})
    }

    // ── إعدادات المتجر ───────────────────────────────────────────────────
    case "settings": {
      const { data } = await admin.from("store_settings").select("paused_until, pause_note, offers_on").eq("seller_id", me).maybeSingle()
      return ok({ settings: data ?? { paused_until: null, pause_note: null, offers_on: true } })
    }
    case "settingsSave": {
      if (!(await seller())) return fail(403, "Open your store first.")
      const row: Record<string, any> = { seller_id: me, updated_at: inHours(0) }
      if (typeof b.offersOn === "boolean") row.offers_on = b.offersOn
      if (b.pauseDays !== undefined) {
        const d = Number(b.pauseDays)
        if (!Number.isInteger(d) || d < 0 || d > 90) return fail(400, "A break can last from 1 to 90 days.")
        const note = text(b.note, 160)
        const bad = note ? ruleProblem(note) : null
        if (bad) return fail(400, bad)
        row.paused_until = d ? inHours(d * 24) : null
        row.pause_note = d && note ? note : null
      }
      const { data, error } = await admin.from("store_settings").upsert(row, { onConflict: "seller_id" }).select("paused_until, pause_note, offers_on").single()
      return error ? fail(502, TRY_LATER) : ok({ settings: data })
    }

    // ── الإحصاءات ────────────────────────────────────────────────────────
    case "insights": {
      const [{ data: orders }, { data: products }, plan] = await Promise.all([
        admin.from("orders").select("user_id, product_id, product_name, quantity, total_price, escrow_status, status, created_at, ship_country").eq("seller_user_id", me).order("created_at", { ascending: false }).limit(1000),
        admin.from("products").select("id, name, price, view_count, stock, active").eq("seller_user_id", me).limit(500),
        currentPlan(admin, me),
      ])
      return ok({ basics: basics(orders ?? [], products ?? []), details: plan ? details(orders ?? [], products ?? []) : null, plan })
    }

    // ── البحوث المحفوظة ──────────────────────────────────────────────────
    case "searches": {
      const { data } = await admin.from("saved_searches").select("id, query, max_price, created_at").eq("user_id", me).order("created_at", { ascending: false }).limit(20)
      return ok({ searches: data ?? [] })
    }
    case "searchSave": {
      const query = text(b.query, 60), max = b.maxPrice === "" || b.maxPrice == null ? null : Number(b.maxPrice)
      if (query.length < 2) return fail(400, "Type at least two letters.")
      if (max !== null && (!Number.isFinite(max) || max <= 0)) return fail(400, "The highest price is not valid.")
      const { count } = await admin.from("saved_searches").select("id", { count: "exact", head: true }).eq("user_id", me)
      if ((count ?? 0) >= 20) return fail(409, "You can have 20 search alerts. Delete one first.")
      const { data, error } = await admin.from("saved_searches").insert({ user_id: me, query, max_price: max }).select("id, query, max_price, created_at").single()
      if (error?.code === "23505") return ok({ already: true })
      return error ? fail(502, TRY_LATER) : ok({ search: data })
    }
    case "searchDelete": {
      const { error } = await admin.from("saved_searches").delete().eq("id", Number(b.searchId)).eq("user_id", me)
      return error ? fail(502, TRY_LATER) : ok({})
    }

    // ── العلامة الرسمية ──────────────────────────────────────────────────
    case "brand": {
      const { data } = await admin.from("brand_applications").select("brand_name, website, note, status, review_note, created_at").eq("user_id", me).maybeSingle()
      return ok({ application: data ?? null, plan: await currentPlan(admin, me) })
    }
    case "brandApply": {
      if (!(await seller())) return fail(403, "Open your store first.")
      const brand_name = text(b.brandName, 60), website = text(b.website, 200), note = text(b.note, 600) || null
      if (brand_name.length < 2) return fail(400, "Enter the brand name.")
      let host = ""
      try { const u = new URL(website); host = u.protocol === "https:" && u.hostname.includes(".") ? u.hostname : "" } catch {}
      if (!host) return fail(400, "Enter the brand's official website, starting with https://")
      const { data: old } = await admin.from("brand_applications").select("status").eq("user_id", me).maybeSingle()
      if (old && old.status !== "rejected") return fail(409, old.status === "approved" ? "Your brand is already approved." : "Your application is already under review.")
      const { data, error } = await admin.from("brand_applications").upsert(
        { user_id: me, brand_name, website, note, status: "pending", review_note: null, reviewed_by: null, reviewed_at: null, created_at: inHours(0) }, { onConflict: "user_id" })
        .select("brand_name, website, note, status, review_note, created_at").single()
      return error ? fail(502, TRY_LATER) : ok({ application: data })
    }

    // ── سجلّ المدفوعات: ما دفعه المستخدم، وما له من بيع أو استرداد ───────────
    case "payments": {
      const [{ data: paid }, { data: outs }, { data: older }] = await Promise.all([
        admin.from("payment_intents").select("pi_payment_id, kind, amount, status, txid, product_id, quantity, unit_price, discount, details, tier, months, order_id, period_end, created_at, fulfilled_at, failure")
          .eq("user_id", me).order("created_at", { ascending: false }).limit(60),
        admin.from("seller_payouts").select("id, order_id, seller_user_id, payee_user_id, amount, status, pi_tx_id, created_at, settled_at")
          .or(`payee_user_id.eq.${me},and(payee_user_id.is.null,seller_user_id.eq.${me})`).order("created_at", { ascending: false }).limit(60),
        // طلبات دُفعت قبل وجود سجلّ الدفعات.
        admin.from("orders").select("id, pi_payment_id, pi_tx_id, product_id, product_name, seller_name, quantity, unit_price, total_price, created_at")
          .eq("user_id", me).not("pi_payment_id", "is", null).order("created_at", { ascending: false }).limit(60),
      ])
      const known = new Set((paid ?? []).map((p) => p.pi_payment_id))
      const old = (older ?? []).filter((o) => !known.has(o.pi_payment_id)).map((o) => ({
        pi_payment_id: o.pi_payment_id, kind: "order", amount: o.total_price, status: "fulfilled", txid: o.pi_tx_id, product_id: o.product_id, quantity: o.quantity,
        unit_price: o.unit_price, discount: 0, tier: null, months: null, order_id: o.id, period_end: null, created_at: o.created_at, product_name: o.product_name, seller_name: o.seller_name, saving: false,
      }))
      return ok({
        paid: [...(paid ?? []).map(({ details: d, failure, ...p }: any) => ({ ...p, product_name: d?.product?.name ?? null, seller_name: d?.product?.seller_name ?? null, saving: p.status === "open" && !!failure })), ...old]
          .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at)).slice(0, 80),
        received: (outs ?? []).map((o) => ({ id: o.id, order_id: o.order_id, amount: o.amount, kind: o.payee_user_id != null ? "refund" : "sale", status: o.status, txid: o.pi_tx_id, created_at: o.created_at, settled_at: o.settled_at })),
      })
    }
  }
  return fail(400, "Unknown action")
}
