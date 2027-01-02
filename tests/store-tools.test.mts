// العروض والكوبونات والاستراحة والتنبيهات والإحصاءات ولوحة الإدارة — المسارات المنشورة.
import { POST as store } from "../app/api/dabia/store/route"
import { POST as wallet } from "../app/api/dabia/wallet/route"
import { POST as admin } from "../app/api/dabia/admin/route"
import { createECDH, createPublicKey, verify } from "node:crypto"
import webpush from "web-push"
import { DELETE as pushDelete, GET as pushGet, POST as pushPost } from "../app/api/dabia/push/route"
import { call, db, finish, t } from "./fake-db.mts"
import { matchesSearch, productNews } from "../lib/dabia/alerts"
import { details } from "../lib/dabia/insights"
import { couponDiscount, newCoupon, offerProblem } from "../lib/dabia/offers"
import { planEnd } from "../lib/dabia/plans"
import { translateAr } from "../lib/i18n/ar"

const day = (d: number) => new Date(Date.now() + d * 864e5).toISOString()
db.users = [{ id: 1, pi_uid: "buyer", username: "maya", role: "buyer", status: "active", wallet_balance: 0 }, { id: 2, pi_uid: "seller", username: "karim", role: "merchant", status: "active", wallet_balance: 5 }, { id: 15, pi_uid: "boss", username: "boss", role: "merchant", status: "active" }]
db.products = [{ id: 7, name: "Lamp", price: 100, active: true, stock: 5, seller_user_id: 2, seller_name: "Light", view_count: 10 }]
const s = (action: string, b: any = {}, as = "buyer") => call(store, { action, ...b }, as), ad = (action: string, b: any = {}, as = "boss") => call(admin, { action, ...b }, as)

// العروض
t("حدود العرض", !!offerProblem(59.9, 100) && !offerProblem(60, 100) && !!offerProblem(100, 100) && !!offerProblem("x", 100) && !!offerProblem(-1, 100))
let r = await s("offerCreate", { productId: 7, amount: 50 }); t("عرض منخفض جداً يُرفض", r.s === 400, r)
r = await s("offerCreate", { productId: 7, amount: 80 }, "seller"); t("لا عرض على منتجي", r.s === 409, r)
r = await s("offerCreate", { productId: 7, amount: 80, message: "pay with paypal" }); t("رسالة بدفع خارج Pi تُرفض", r.s === 400, r)
r = await s("offerCreate", { productId: 7, amount: 80 }); const id = r.b.offer?.id; t("عرض يصل البائع بإشعار", r.s === 200 && db.notifications.some((n) => n.user_id === 2), r)
t("عرض واحد مفتوح لكل منتج", (await s("offerCreate", { productId: 7, amount: 85 })).s === 409)
t("المشتري لا يقبل عرضه بنفسه", (await s("offerAnswer", { offerId: id, answer: "accept" })).s === 409)
t("الغريب لا يراه", (await s("offerAnswer", { offerId: id, answer: "accept" }, "boss")).s === 404)
t("سعر مقابل خارج الحدود يُرفض", (await s("offerAnswer", { offerId: id, answer: "counter", amount: 120 }, "seller")).s === 400)
t("البائع يقترح سعراً", (await s("offerAnswer", { offerId: id, answer: "counter", amount: 90 }, "seller")).b.offer?.status === "countered")
t("البائع لا يقبل عن المشتري", (await s("offerAnswer", { offerId: id, answer: "accept" }, "seller")).s === 409)
r = await s("offerAnswer", { offerId: id, answer: "accept" }); t("المشتري يقبل بالسعر الجديد", r.b.offer?.status === "accepted" && r.b.offer.amount === 90, r)
r = await s("offerFor", { productId: 7 }); t("صفحة المنتج ترى العرض المقبول", r.b.offer?.id === id)
db.product_offers[0].expires_at = day(-1); t("عرض انتهى لا يظهر ولا يمنع غيره", (await s("offerFor", { productId: 7 })).b.offer === null && (await s("offerCreate", { productId: 7, amount: 70 })).s === 200)
r = await s("offers", {}, "seller"); t("قائمة البائع باسم المشتري", r.b.offers.length === 2 && r.b.offers[0].buyer === "maya", r)
t("الغريب لا يرى عروضاً", (await s("offers", {}, "boss")).b.offers.length === 0)

// الاستراحة والكوبونات
t("المشتري لا يغيّر إعدادات متجر", (await s("settingsSave", { pauseDays: 3 })).s === 403 && (await s("couponCreate", { code: "TEN", percent: 10 })).s === 403)
r = await s("settingsSave", { pauseDays: 7, note: "Travel" }, "seller"); t("الاستراحة تُحفظ", Date.parse(r.b.settings?.paused_until) > Date.now(), r)
t("لا عروض أثناء الاستراحة", (await s("offerCreate", { productId: 7, amount: 70 }, "boss")).s === 409)
await s("settingsSave", { offersOn: false }, "seller"); t("إيقاف العروض لا يلغي الاستراحة", !!db.store_settings[0].paused_until && db.store_settings[0].offers_on === false)
r = await s("settingsSave", { pauseDays: 0 }, "seller"); t("فتح المتجر", r.b.settings?.paused_until === null)
for (const b of [{ code: "A" }, { code: "a b" }, { code: "TEN", percent: 0 }, { code: "TEN", percent: 71 }, { code: "TEN", percent: 5, days: 400 }, { code: "TEN", percent: 5, maxUses: 0.5 }]) t(`كوبون غير صالح ${JSON.stringify(b)}`, "error" in newCoupon({ percent: 10, ...b }))
for (const code of ["ONE", "TWO", "TRI"]) t(`كوبون ${code}`, (await s("couponCreate", { code, percent: 10, minTotal: "", maxUses: "", days: "30" }, "seller")).s === 200)
t("الرابع يحتاج باقة", (await s("couponCreate", { code: "FOUR", percent: 10 }, "seller")).s === 409)
db.subscriptions = [{ user_id: 2, tier: "pro", expires_at: day(5) }]; t("مع الباقة يُقبل", (await s("couponCreate", { code: "FOUR", percent: 10 }, "seller")).s === 200)
t("لا يُحذف كوبون غيري", (await s("couponDelete", { couponId: db.seller_coupons[0].id })).s === 200 && db.seller_coupons.length === 4)
t("الخصم بأربع منازل", couponDiscount(10, 0.3333) === 0.0333)

// الإحصاءات
db.orders = [{ id: 1, user_id: 1, seller_user_id: 2, product_id: 7, total_price: 100, escrow_status: "held", status: "confirmed", created_at: day(-1), ship_country: "DZ" }, { id: 2, user_id: 1, seller_user_id: 2, product_id: 7, total_price: 50, escrow_status: "released", status: "delivered", created_at: day(-40) }, { id: 3, user_id: 1, seller_user_id: 2, product_id: 7, total_price: 999, escrow_status: "refunded", status: "cancelled", created_at: day(-1) }]
r = await s("insights", {}, "seller"); t("الأرقام من الطلبات ولا تعدّ المسترَدّ", r.b.basics.sales === 150 && r.b.basics.held === 100 && r.b.basics.toShip === 1 && r.b.details.days.length === 30 && r.b.details.last30 === 100, r)
db.subscriptions = []; t("التفاصيل للمشتركين فقط", (await s("insights", {}, "seller")).b.details === null)
t("نسبة الشراء لا تتجاوز 100%", details([1, 2].map(() => ({ user_id: 1, product_id: 7, total_price: 1, escrow_status: "held", created_at: day(0) })), [{ id: 7, name: "x", price: 1, view_count: 1 }]).products[0].rate === 100)

// التنبيهات
const p = (o: any) => ({ id: 1, name: "Lamp", price: 100, stock: 3, active: true, seller_user_id: 2, ...o })
t("انخفاض السعر خبر، ورفعه ليس خبراً", productNews(p({}), p({ price: 80 }))?.kind === "deal" && !productNews(p({}), p({ price: 120 })) && !productNews(p({}), p({ price: 99.9 })))
t("عودة المخزون خبر، والنفاد ليس خبراً", productNews(p({ stock: 0 }), p({}))?.kind === "new_arrival" && !productNews(p({}), p({ stock: 0 })) && !productNews(p({ stock: 0 }), p({ active: false })))
t("البحث المحفوظ يطابق كل كلماته وسعره", matchesSearch({ query: "desk lamp", max_price: 20 }, { name: "Oak Lamp for Desk", price: 20 }) && !matchesSearch({ query: "desk lamp", max_price: 19 }, { name: "Desk lamp", price: 20 }) && !matchesSearch({ query: "desk chair", max_price: null }, { name: "Desk lamp", price: 1 }))
t("تنبيه بحث يُحفظ مرّة", (await s("searchSave", { query: "Lamp" })).s === 200 && (await s("searchSave", { query: "lamp" })).b.already && db.saved_searches.length === 1)
t("لا يُحذف تنبيه غيري", (await s("searchDelete", { searchId: db.saved_searches[0].id }, "seller")).s === 200 && db.saved_searches.length === 1)

// المدفوعات
db.payment_intents = [{ pi_payment_id: "n", user_id: 1, kind: "order", amount: 5, status: "fulfilled", details: { product: { name: "Lamp" }, shipping: { recipient_phone: "055" } }, created_at: day(0) }, { pi_payment_id: "z", user_id: 2, kind: "order", amount: 9, status: "open", created_at: day(0) }]
db.orders.push({ id: 9, user_id: 1, pi_payment_id: "old", product_name: "Old", total_price: 3, created_at: day(-90) }, { id: 10, user_id: 1, pi_payment_id: "n", total_price: 5, created_at: day(0) })
db.seller_payouts = [{ id: 1, order_id: 1, seller_user_id: 2, payee_user_id: null, amount: 50, status: "pending", created_at: day(0) }, { id: 2, order_id: 3, seller_user_id: 2, payee_user_id: 1, amount: 999, status: "settled", created_at: day(0) }]
r = await s("payments"); t("مدفوعاتي وحدها، قديمها وجديدها بلا تكرار", r.b.paid.map((x: any) => x.pi_payment_id).join() === "n,old" && !JSON.stringify(r.b).includes("055"), r)
t("الاسترداد يصل المشتري والبيع يصل البائع", r.b.received.length === 1 && r.b.received[0].kind === "refund" && (await s("payments", {}, "seller")).b.received[0].amount === 50)

// طلب العلامة ولوحة الإدارة
t("موقع غير آمن يُرفض", (await s("brandApply", { brandName: "Lumo", website: "http://lumo.com" }, "seller")).s === 400)
t("طلب العلامة يُرسل مرّة", (await s("brandApply", { brandName: "Lumo", website: "https://lumo.com" }, "seller")).s === 200 && (await s("brandApply", { brandName: "Lumo", website: "https://lumo.com" }, "seller")).s === 409)
for (const a of ["overview", "userStatus", "brandReview", "disputeSettle", "reportResolve", "withdrawalClose"]) t(`${a} مغلق على غير المشرف`, (await ad(a, { userId: 2, approve: true }, "seller")).s === 403)
t("الواجهة تسأل فقط: هل أنا مشرف؟", (await ad("me", {}, "seller")).b.admin === false && (await ad("me")).b.admin === true && (await ad("me", {}, "nobody")).b.admin === false)
t("المشرف يقبل العلامة", (await ad("brandReview", { userId: 2, approve: true })).s === 200 && db.brand_applications[0].status === "approved" && (await ad("brandReview", { userId: 2, approve: false })).s === 409)
db.order_disputes = [{ id: 5, order_id: 1, status: "open", reason: "broken" }]; db.seller_payouts = []
r = await ad("disputeSettle", { disputeId: 5, outcome: "refund" }); t("النزاع يُحسم للمشتري", r.s === 200 && db.orders[0].escrow_status === "refunded" && db.seller_payouts[0].payee_user_id === 1 && db.seller_payouts[0].amount === 100, r)
t("ولا يُحسم مرّتين", (await ad("disputeSettle", { disputeId: 5, outcome: "release" })).s === 409 && db.seller_payouts.length === 1)
db.withdrawal_requests = [{ id: 1, user_id: 2, amount: 10, status: "pending" }]
t("السحب بلا رقم معاملة يُرفض", (await ad("withdrawalClose", { requestId: 1, status: "paid" })).s === 400)
t("رفض السحب يعيد الرصيد مرّة", (await ad("withdrawalClose", { requestId: 1, status: "rejected" })).s === 200 && db.users[1].wallet_balance === 15 && (await ad("withdrawalClose", { requestId: 1, status: "rejected" })).s === 409 && db.users[1].wallet_balance === 15)

// المحفظة: ما بِيع يظهر مرّة واحدة، في مكان واحد
db.orders = [{ id: 90, seller_user_id: 2, user_id: 1, total_price: 7, escrow_status: "held", pi_payment_id: "h" }, { id: 91, seller_user_id: 2, user_id: 1, total_price: 50, escrow_status: "held", pi_payment_id: null }]
db.seller_payouts = [{ id: 1, seller_user_id: 2, payee_user_id: null, amount: 3, status: "pending" }, { id: 2, seller_user_id: 2, payee_user_id: null, amount: 4, status: "settled" }, { id: 3, seller_user_id: 2, payee_user_id: 1, amount: 9, status: "pending" }]
r = await call(wallet, {}, "seller"); t("أرباح البائع: محجوز وفي الطريق ووصل", r.b.earnings.held === 7 && r.b.earnings.onTheWay === 3 && r.b.earnings.sent === 4, r)
r = await call(wallet, {}, "buyer"); t("والمسترَدّ يظهر للمشتري وحده", r.b.earnings.onTheWay === 9 && r.b.earnings.held === 0, r)

// إشعار الجهاز: المفتاح يُشتقّ على الخادم، والمتصفح يتحقّق من التوقيع به
const pushKey = (await (await pushGet()).json()).publicKey as string, raw = Buffer.from(pushKey, "base64url")
t("مفتاح عام صالح ولا يحمل السرّ", raw.length === 65 && raw[0] === 4 && !pushKey.includes(process.env.SUPABASE_SERVICE_ROLE_KEY!))
const dev = createECDH("prime256v1"); dev.generateKeys()
const sent = webpush.generateRequestDetails({ endpoint: "https://push.example.com/x", keys: { p256dh: dev.getPublicKey("base64url"), auth: Buffer.alloc(16, 1).toString("base64url") } }, "{}")
const [jh, jp, sig] = String(sent.headers.Authorization).match(/t=([^,]+)/)![1].split("."), jwk = createPublicKey({ key: { kty: "EC", crv: "P-256", x: raw.subarray(1, 33).toString("base64url"), y: raw.subarray(33).toString("base64url") }, format: "jwk" })
t("والتوقيع يطابقه", verify("sha256", Buffer.from(`${jh}.${jp}`), { key: jwk, dsaEncoding: "ieee-p1363" }, Buffer.from(sig, "base64url")))
db.push_subscriptions = []; const device = { endpoint: "https://push.example.com/d", p256dh: "a", auth: "b" }
await call(pushPost, device, "buyer"); await call(pushPost, device, "seller")
t("الجهاز يتبع آخر حساب دخل منه", db.push_subscriptions.length === 1 && Number(db.push_subscriptions[0].user_id) === 2, db.push_subscriptions)
await call(pushDelete, device, "buyer"); t("لا يفصله حساب آخر", db.push_subscriptions.length === 1); await call(pushDelete, device, "seller"); t("والخروج يفصله", db.push_subscriptions.length === 0)

// تواريخ الباقة والترجمة
const at = Date.parse("2027-01-10T00:00:00Z"), iso = (d: Date) => d.toISOString().slice(0, 10)
t("التجديد يُضاف إلى المتبقّي", iso(planEnd({ tier: "pro", expires_at: "2027-01-20T00:00:00Z" }, "pro", 1, at)) === "2027-02-20" && iso(planEnd(null, "pro", 12, at)) === "2028-01-10" && iso(planEnd(null, "pro", 1, Date.parse("2027-01-31T00:00:00Z"))) === "2027-02-28")
t("رسائل الخادم معرّبة", translateAr("This item is out of stock. You have not been charged.") === "نفد هذا المنتج. لم يُخصم منك شيء." && translateAr("Paid until 5 Feb 2027") === "مدفوعة حتى 5 فبراير 2027" && translateAr("Add 3 months · Pay 147π") === "إضافة 3 أشهر · ادفع 147π")
finish()
