// المنتجات التجريبية لا تُشترى. يشغّل مسار الدفع المنشور نفسه، والشبكة وحدها مزيّفة:
// المهمّ ألّا يصل طلب «approve» إلى Pi، فبدونه لا يُخصم شيء من المشتري.
import { NextRequest } from "next/server"
import { isDemoListing } from "../lib/dabia/catalogue"
import { POST } from "../app/api/dabia/payments/route"
import { call, db, finish, pi, t } from "./fake-db.mts"

t("متجر تجريبي بلا حساب = تجريبي", isDemoListing(null, "TechStore") && isDemoListing(undefined, "HomeStore"))
t("بائع حقيقي اسم متجره TechStore ليس تجريبياً", !isDemoListing(7, "TechStore") && !isDemoListing("7", "TechStore"))
t("منتج حقيقي بلا حساب مرتبط ليس تجريبياً", !isDemoListing(null, "ALjbk"))

const shipping = { recipient_name: "Maya", recipient_phone: "1", ship_country: "DZ", ship_city: "Algiers", ship_address: "1 St" }
db.users = [{ id: 1, pi_uid: "buyer" }]
const approve = async (p: any) => {
  db.products = [{ id: 1, name: "Item", price: 299, active: true, ...p }]; db.payment_intents = []; pi.approved = []
  pi.pays.pay = { identifier: "pay", user_uid: "buyer", amount: 299, metadata: {}, status: {} }
  const r = await call(POST, { action: "approve", paymentId: "pay", order: { productId: 1, quantity: 1, shipping } })
  return { status: r.s, body: r.b, approved: pi.approved.length }
}
for (const name of ["TechStore", "SportGear", "HomeStore", "FashionHub"]) {
  const r = await approve({ seller_user_id: null, seller_name: name })
  t(`${name}: يُرفض قبل أن يخصم Pi`, r.status === 409 && r.approved === 0 && /demo product/.test(r.body.error), r)
}
let r = await approve({ seller_user_id: 7, seller_name: "TechStore" })
t("منتج بائع حقيقي يُوافَق عليه", r.status === 200 && r.approved === 1, r)
r = await approve({ seller_user_id: null, seller_name: "ALjbk" })
t("منتج بلا حساب بائع يُرفض: لا أحد يستلم المال", r.status === 409 && r.approved === 0, r)
finish()
