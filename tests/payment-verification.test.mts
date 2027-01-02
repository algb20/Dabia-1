// الدفع من أوّله إلى آخره على المسار المنشور: التسعير، الموافقة قبل الخصم، التنفيذ
// مرّة واحدة، واستكمال ما انقطع.
import { POST } from "../app/api/dabia/payments/route"
import { broken, call, db, finish, pi, t } from "./fake-db.mts"
import { sweepIntents, sweepPlans } from "../lib/dabia/checkout"
import { getAdminClient } from "../lib/dabia/db/admin"

const ship = { recipient_name: "Maya", recipient_phone: "1", ship_country: "DZ", ship_city: "Algiers", ship_address: "1 St", ship_postal: "" }
const day = (d: number) => new Date(Date.now() + d * 864e5).toISOString()
function reset() {
  for (const k of Object.keys(db)) delete db[k]
  db.users = [{ id: 1, pi_uid: "buyer", role: "buyer", status: "active", account_type: "standard" }, { id: 2, pi_uid: "seller", role: "merchant", status: "active", account_type: "standard" }]
  db.products = [{ id: 7, name: "Lamp", image: "/l.jpg", price: 100, active: true, stock: 5, seller_user_id: 2, seller_name: "Light" }]
  broken.clear(); Object.assign(pi, { pays: {}, approved: [], completed: [], cancelled: [], down: false })
}
const pay = (id: string, amount: number, over: any = {}) => { pi.pays[id] = { identifier: id, user_uid: "buyer", amount, metadata: {}, status: {}, transaction: null, ...over } }
const order = (o: any = {}) => ({ productId: 7, quantity: 1, shipping: ship, ...o })
const approve = (id: string, body: any, as?: string) => call(POST, { action: "approve", paymentId: id, ...body }, as)
const complete = (id: string) => { pi.pays[id].transaction = { txid: `tx-${id}` }; return call(POST, { action: "complete", paymentId: id, txid: `tx-${id}` }) }
/** الرفض الصحيح: Pi لم تُبلَّغ بالخصم قطّ. */
async function refused(name: string, amount: number, body: any, over: any = {}, as?: string) {
  pay("r", amount, over); const r = await approve("r", body, as)
  t(`${name}: يُرفض قبل الخصم`, r.s >= 400 && !pi.approved.length && !!r.b.error, r)
}

reset(); pay("a", 100)
let r = await approve("a", { order: order() })
t("دفعة سليمة يُوافَق عليها", r.s === 200 && pi.approved.length === 1, r)
t("ما دُفع لأجله محفوظ قبل الخصم", db.payment_intents[0].details.shipping.recipient_name === "Maya" && db.payment_intents[0].amount === 100)
r = await complete("a")
t("الطلب يُنشأ محجوز المال", r.b.ok && r.b.order.escrow_status === "held" && r.b.order.total_price === 100 && r.b.order.ship_city === "Algiers", r)
r = await complete("a"); await complete("a")
t("تكرار الإكمال لا ينشئ طلباً ثانياً", r.b.ok && db.orders.length === 1 && pi.completed.length === 1)
t("إشعار واحد لكل طرف", db.notifications.length === 2, db.notifications)
r = await approve("a", { order: order() }); t("دفعة منفّذة لا تُستعمل ثانية", r.s === 409, r)

reset(); await refused("مبلغ أقلّ", 99.99, { order: order() }); await refused("مبلغ أكبر", 101, { order: order() })
await refused("ثلاث قطع بسعر واحدة", 100, { order: order({ quantity: 3 }) }); await refused("كمية تفوق المخزون", 600, { order: order({ quantity: 6 }) })
for (const q of [0, -1, 1.5, "x", 1e6]) await refused(`كمية ${q}`, 100, { order: order({ quantity: q }) })
await refused("بلا عنوان", 100, { order: order({ shipping: {} }) }); await refused("بلا طلب ولا باقة", 100, {}); await refused("منتج غير موجود", 100, { order: order({ productId: 99 }) })
await refused("دفعة شخص آخر", 100, { order: order() }, { user_uid: "other" }); await refused("غير مسجّل", 100, { order: order() }, {}, "nobody")
await refused("دفعة ملغاة", 100, { order: order() }, { status: { cancelled: true } }); await refused("شراء منتجي", 100, { order: order() }, { user_uid: "seller" }, "seller")
for (const [n, p] of [["منتج مخفي", { active: false }], ["بلا حساب بائع", { seller_user_id: null }], ["بلا سعر", { price: 0 }], ["نفد", { stock: 0 }]] as const) { reset(); Object.assign(db.products[0], p); await refused(n, 100, { order: order() }) }
reset(); db.store_settings = [{ seller_id: 2, paused_until: day(3) }]; await refused("متجر في استراحة", 100, { order: order() })
db.store_settings[0].paused_until = day(-1); pay("b", 100); t("استراحة انتهت لا تمنع", (await approve("b", { order: order() })).s === 200)
reset(); broken.add("payment_intents"); await refused("تعذّر حفظ سجلّ الدفعة", 100, { order: order() })

// السعر يُقفل عند الموافقة
reset(); pay("c", 100); await approve("c", { order: order() }); db.products[0].price = 500
r = await approve("c", { order: order({ quantity: 5 }) }); t("إعادة الطلب من Pi لا تغيّر المحفوظ", r.s === 200 && db.payment_intents[0].quantity === 1)
r = await complete("c"); t("رفع السعر بعد الموافقة لا يمسّ المشتري", r.b.order?.total_price === 100, r)

// العروض والكوبونات
reset(); db.product_offers = [{ id: 4, product_id: 7, buyer_id: 1, seller_id: 2, amount: 80, list_price: 100, status: "accepted", expires_at: day(1) }]
pay("d", 80); await approve("d", { order: order({ offerId: 4 }) }); r = await complete("d")
t("العرض المقبول يُشترى بسعره ثم يُغلق", r.b.order?.total_price === 80 && db.product_offers[0].status === "used", r)
for (const [n, p] of [["عرض مستعمَل", { status: "used" }], ["عرض منتهٍ", { status: "accepted", expires_at: day(-1) }], ["عرض بانتظار الردّ", { status: "pending", expires_at: day(1) }], ["عرض مشترٍ آخر", { status: "accepted", expires_at: day(1), buyer_id: 9 }]] as const) {
  Object.assign(db.product_offers[0], { buyer_id: 1 }, p); pi.approved = []; await refused(n, 80, { order: order({ offerId: 4 }) }) }
reset(); db.seller_coupons = [{ id: 3, seller_id: 2, code: "TEN", percent: 10, min_total: 50, max_uses: 1, expires_at: null, active: true }]
pay("e", 180); await approve("e", { order: order({ quantity: 2, coupon: " ten " }) }); r = await complete("e")
t("الكوبون يخصم ويُحفظ الخصم", r.b.order?.total_price === 180 && r.b.order.discount === 20, r)
pi.approved = []; await refused("كوبون استُعمل بالكامل", 90, { order: order({ coupon: "TEN" }) })
Object.assign(db.seller_coupons[0], { max_uses: null, seller_id: 8 }); await refused("كوبون متجر آخر", 90, { order: order({ coupon: "TEN" }) })

// الانقطاع
reset(); pay("f", 100); await approve("f", { order: order() }); broken.add("orders"); r = await complete("f")
t("دُفع وتعذّر الحفظ: يُقال له إنّه محفوظ", r.s === 503 && /safe/.test(r.b.error) && db.pi_payments_in.length === 1 && db.payment_intents[0].status === "open", r)
broken.clear(); db.payment_intents[0].created_at = day(-1)
let sw = await sweepIntents(getAdminClient()!); t("المهمّة اليومية تُكمله", sw.finished === 1 && db.orders.length === 1 && db.payment_intents[0].status === "fulfilled", sw)
reset(); pay("g", 100); await approve("g", { order: order() }); r = await call(POST, { action: "recover", paymentId: "g" })
t("دفعة لم تُوقَّع تُلغى عند الدخول", r.b.cancelled && pi.cancelled.length === 1 && db.payment_intents[0].status === "cancelled" && !db.orders, r)
reset(); pay("h", 100); await approve("h", { order: order() }); pi.pays.h.transaction = { txid: "t" }; r = await call(POST, { action: "recover", paymentId: "h" })
t("دفعة وُقّعت تُكمَل عند الدخول", r.b.kind === "order" && db.orders.length === 1 && !pi.cancelled.length, r)
reset(); pay("i", 100); r = await complete("i"); t("دفعة لم نوافق عليها لا تُنفَّذ", r.s === 409 && !db.orders, r)

// الباقات
reset(); pay("p", 49); await approve("p", { plan: { tier: "pro", months: 1 } }); r = await complete("p")
t("الباقة تُفعَّل مع الشارة", r.b.kind === "subscription" && !!r.b.periodEnd && db.users[0].account_type === "premium", { r, u: db.users[0] })
await complete("p"); t("دفعة الباقة لا تُمدّد مرّتين", db.subscriptions.length === 1)
pi.approved = []; await refused("باقة بسعر أقلّ", 1, { plan: { tier: "pro", months: 1 } }); await refused("سنة بسعر شهر", 49, { plan: { tier: "pro", months: 12 } })
await refused("مدّة غير معروضة", 98, { plan: { tier: "pro", months: 2 } }); await refused("علامة بلا موافقة", 199, { plan: { tier: "enterprise", months: 1 } })
db.brand_applications = [{ user_id: 1, status: "approved" }]; pay("q", 199); t("علامة مقبولة تدفع", (await approve("q", { plan: { tier: "enterprise", months: 1 } })).s === 200)
reset(); pay("u", 49); await approve("u", { plan: { tier: "pro", months: 1 } }); broken.add("apply_subscription"); r = await complete("u")
t("باقة دُفعت وتعذّر تفعيلها تبقى مفتوحة", r.s === 503 && db.payment_intents[0].status === "open" && !!db.payment_intents[0].failure && db.users[0].account_type === "standard", r)
reset(); db.users[0].account_type = "premium"; db.subscriptions = [{ user_id: 1, tier: "pro", expires_at: day(-1) }, { user_id: 2, tier: "pro", expires_at: day(2.5) }]
const sp = await sweepPlans(getAdminClient()!); t("الشارة تُنزع عند الانتهاء ويُذكَّر من قارب", sp.ended === 1 && sp.reminded === 1 && db.users[0].account_type === "standard", sp)
t("لا تُنزع مرّتين", (await sweepPlans(getAdminClient()!)).ended === 0)
finish()
