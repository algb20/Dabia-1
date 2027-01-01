// فتح المتجر بشروط Pi: القواعد، ثم المسارات المنشورة نفسها بقاعدة مزيّفة
import { NextRequest } from "next/server"
import { canSell, checkStore, ruleProblem, SELLER_RULES } from "../lib/dabia/seller-rules"
import { POST as openStore } from "../app/api/dabia/seller/route"
import { POST as products } from "../app/api/dabia/products/route"
let ok = 0, bad = 0
const t = (n: string, c: boolean, x: unknown = "") => { c ? ok++ : bad++; console.log(c ? "✅" : "❌", n, c ? "" : JSON.stringify(x)) }
const yes = { adult: true, kyc: true, rules: true }

for (const s of ["Visit https://my-shop.com", "see shop.store", "WhatsApp: 0555", "Contact me on telegram", "+213 555 010 203", "تواصل معنا على واتساب", "Payment by PayPal", "USDT accepted", "cash only", "Cash on delivery", "الدفع عند الاستلام", "Sell my 100 pi for cash", "KYC service", "send your passphrase", "handgun", "pack of cigarettes", "casino chips", "first copy sneakers", "replica watch"])
  t(`يُرفض: ${s}`, !!ruleProblem(s))
for (const s of ["Car cigarette lighter charger", "Smart watch with WhatsApp notifications", "Wallet that holds 8 credit cards and cash", "1:18 replica model car", "AMD Ryzen 7 5800H - RAM 16GB 1 · 3D: d0 / 15.6 in", "عشب صناعي وحشيش للحديقة", "Raspberry Pi 5 case", "Size 42-44, weighs 1.250 kg", "Steel cash box with lock", "We send it in 2 days, free returns", "Glue gun 60W", "Apple pie for 4"])
  t(`يُقبل: ${s}`, !ruleProblem(s), ruleProblem(s))
t("الشروط نفسها واضحة وعددها 6", SELLER_RULES.length === 6)
t("اسم صالح", "storeName" in checkStore({ ...yes, storeName: "  Maya   Studio " }))
for (const storeName of ["", "a", "x".repeat(41), "Pi Network Shop", "Dabia Official", "shop.com", "<b>x", 5]) t(`اسم متجر مرفوض: ${String(storeName).slice(0, 16)}`, "error" in checkStore({ ...yes, storeName }))
for (const k of ["adult", "kyc", "rules"]) t(`بلا موافقة ${k} لا متجر`, "error" in checkStore({ ...yes, storeName: "Maya", [k]: "true" }))
t("المشتري والموقوف لا يبيعان", !canSell({ role: "buyer", status: "active" }) && !canSell({ role: "merchant", status: "suspended" }) && !canSell(null) && canSell({ role: "company", status: "active" }))

let row: any, patches: any[] = [], ignoreRole = false, inserted: any[] = []
globalThis.fetch = (async (input: any, init: any) => {
  const url = String(input?.url ?? input), m = init?.method ?? input?.method ?? "GET"; const json = (v: unknown, s = 200) => new Response(JSON.stringify(v), { status: s, headers: { "content-type": "application/json" } })
  if (url.endsWith("/me")) return json({ uid: "u15", username: "maya" })
  if (url.includes("/rest/v1/users")) {
    if (m === "PATCH") { const p = JSON.parse(init.body); patches.push({ url, p }); row = { ...row, ...p, ...(ignoreRole ? { role: "buyer" } : {}) } }
    return json(/object/.test(new Headers(init?.headers).get("accept") ?? "") ? row : [row])
  }
  if (url.includes("/rest/v1/products")) { inserted.push(JSON.parse(init.body)); return json({ id: 1 }) }
  return json({}, 404)
}) as any
const call = async (fn: any, body: any, token = "t") => { patches = []; inserted = []; const r = await fn(new NextRequest("http://x/api", { method: "POST", headers: token ? { "X-Pi-Token": token } : {}, body: JSON.stringify(body) })); return { s: r.status, b: await r.json() } }
const buyer = () => ({ id: 15, role: "buyer", status: "active", store_name: null, profile: { a: 1 }, pi_uid: "u15" })
const item = { action: "create", product: { name: "Vase", price: 5 } }

row = buyer(); let r = await call(products, item); t("المشتري لا ينشر منتجاً", r.s === 403 && !inserted.length, r)
r = await call(openStore, { ...yes, storeName: "Maya" }, ""); t("غير المسجّل يُرفض", r.s === 401 && !patches.length, r)
r = await call(openStore, { ...yes, storeName: "Maya", kyc: false }); t("بلا محفظة موثّقة يُرفض", r.s === 400 && !patches.length, r)
r = await call(openStore, { ...yes, storeName: "Maya", role: "admin", id: 3, status: "verified" })
t("يفتح متجره هو وبدور تاجر فقط", r.s === 200 && r.b.user.role === "merchant" && patches.length === 1 && patches[0].url.includes("id=eq.15") && Object.keys(patches[0].p).sort().join() === "profile,role,store_name", { r, patches })
t("تاريخ قبول الشروط يُحفظ ولا يُمحى الملف", !!patches[0]?.p.profile.seller_rules?.accepted_at && patches[0].p.profile.a === 1)
r = await call(products, item); t("ثم ينشر منتجاً", r.s === 200 && inserted.length === 1, r)
r = await call(products, { action: "create", product: { name: "Vase", price: 5, description: "Pay with PayPal" } }); t("إعلان بدفع غير Pi يُرفض من الخادم", r.s === 400 && !inserted.length, r)
row = { ...buyer(), role: "company", store_name: "Old" }; r = await call(openStore, { ...yes, storeName: "New" }); t("من لديه متجر لا يتغيّر دوره", r.s === 200 && r.b.user.role === "company" && !patches.length, r)
row = { ...buyer(), status: "suspended" }; r = await call(openStore, { ...yes, storeName: "Maya" }); t("الموقوف لا يعيد تفعيل نفسه", r.s === 403 && !patches.length, r)
row = buyer(); ignoreRole = true; r = await call(openStore, { ...yes, storeName: "Maya" }); t("إن لم تحفظ القاعدة الدور لا يُقال «نجح»", r.s === 502, r)
console.log(`نجح ${ok} · فشل ${bad}`)
process.exit(bad ? 1 : 0)
