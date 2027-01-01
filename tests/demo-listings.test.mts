// المنتجات التجريبية لا تُشترى. يشغّل مسار الدفع المنشور نفسه، والشبكة وحدها مزيّفة:
// المهمّ ألّا يصل طلب «approve» إلى Pi، فبدونه لا يُخصم شيء من المشتري.
import { NextRequest } from "next/server"
import { isDemoListing } from "../lib/dabia/catalogue"
import { POST } from "../app/api/dabia/payments/route"
let ok = 0, bad = 0
const t = (n: string, c: boolean, x: unknown = "") => { c ? ok++ : bad++; console.log(c ? "✅" : "❌", n, c ? "" : x) }

t("متجر تجريبي بلا حساب = تجريبي", isDemoListing(null, "TechStore") && isDemoListing(undefined, "HomeStore"))
t("بائع حقيقي اسم متجره TechStore ليس تجريبياً", !isDemoListing(7, "TechStore") && !isDemoListing("7", "TechStore"))
t("منتج حقيقي بلا حساب مرتبط ليس تجريبياً", !isDemoListing(null, "ALjbk"))

let product: any, approved = 0
const json = (v: unknown) => new Response(JSON.stringify(v), { status: 200, headers: { "content-type": "application/json" } })
globalThis.fetch = (async (input: any) => {
  const u = String(input?.url ?? input)
  if (u.endsWith("/me")) return json({ uid: "buyer", username: "maya" })
  if (u.endsWith("/approve")) { approved++; return json({ ok: true }) }
  if (u.includes("minepi.com")) return json({ identifier: "pay", user_uid: "buyer", amount: product.price, metadata: { productId: 1, quantity: 1 }, status: {} })
  if (u.includes("/rest/v1/products")) return json([product])
  return json(null)
}) as any
const approve = async (p: any) => {
  product = { price: 299, active: true, ...p }; approved = 0
  const r = await POST(new NextRequest("http://x/api/dabia/payments", { method: "POST", headers: { "X-Pi-Token": "t" }, body: JSON.stringify({ action: "approve", paymentId: "pay" }) }))
  return { status: r.status, body: await r.json(), approved }
}
for (const name of ["TechStore", "SportGear", "HomeStore", "FashionHub"]) {
  const r = await approve({ seller_user_id: null, seller_name: name })
  t(`${name}: يُرفض قبل أن يخصم Pi`, r.status === 409 && r.approved === 0 && /demo product/.test(r.body.error), r)
}
let r = await approve({ seller_user_id: 7, seller_name: "TechStore" })
t("منتج بائع حقيقي يُوافَق عليه", r.status === 200 && r.approved === 1, r)
r = await approve({ seller_user_id: null, seller_name: "ALjbk" })
t("منتج حقيقي قديم يُوافَق عليه", r.status === 200 && r.approved === 1, r)
console.log(`نجح ${ok} · فشل ${bad}`)
process.exit(bad ? 1 : 0)
