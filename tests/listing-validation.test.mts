// اختبارات تدقيق بيانات المنتج — بلا قاعدة بيانات ولا شبكة
import { validateListing, firstProblem, MAX_PI_PRICE, MAX_STOCK, MAX_NAME } from "../lib/dabia/listing.ts"

let pass = 0, fail = 0
const ok = (cond: boolean, label: string) => {
  if (cond) { pass++ } else { fail++; console.log(`   ✗ ${label}`) }
}
const fieldsOf = (src: Record<string, unknown>, partial = false) =>
  validateListing(src, { partial }).map(p => p.field).sort()

const good = { name: "Organic T-Shirt", price: 29, stock: 5 }

// ── الصفّ السليم يمرّ ──
ok(validateListing(good).length === 0, "صفّ سليم يمرّ")
ok(firstProblem(validateListing(good)) === null, "firstProblem يُعيد null للسليم")

// ── السعر ──
ok(fieldsOf({ ...good, price: -5 }).includes("price"), "سعر سالب يُرفض")
ok(fieldsOf({ ...good, price: 0 }).includes("price"), "سعر صفر يُرفض")
ok(fieldsOf({ ...good, price: "abc" }).includes("price"), "سعر ليس رقماً يُرفض")
ok(fieldsOf({ name: "x", stock: 1 }).includes("price"), "سعر غائب يُرفض عند الإنشاء")
ok(fieldsOf({ ...good, price: MAX_PI_PRICE + 1 }).includes("price"), "سعر فوق الحدّ يُرفض")
ok(validateListing({ ...good, price: MAX_PI_PRICE }).length === 0, "السعر عند الحدّ تماماً يمرّ")
ok(validateListing({ ...good, price: 0.0001 }).length === 0, "سعر كسريّ صغير يمرّ")

// ── الاسم ──
ok(fieldsOf({ ...good, name: "" }).includes("name"), "اسم فارغ يُرفض")
ok(fieldsOf({ ...good, name: "   " }).includes("name"), "اسم من مسافات يُرفض")
ok(fieldsOf({ ...good, name: "x".repeat(MAX_NAME + 1) }).includes("name"), "اسم أطول من الحدّ يُرفض")
ok(validateListing({ ...good, name: "x".repeat(MAX_NAME) }).length === 0, "اسم عند الحدّ تماماً يمرّ")

// ── الخصم المُلفَّق: جوهر الأمر ──
ok(fieldsOf({ ...good, price: 20, original_price: 10 }).includes("original_price"),
   "سعر أصلي أقلّ من السعر = ارتفاع متنكّر في خصم — يُرفض")
ok(validateListing({ ...good, price: 20, original_price: 30 }).length === 0, "خصم حقيقي يمرّ")
ok(validateListing({ ...good, price: 20, original_price: 20 }).length === 0, "سعر أصلي مساوٍ يمرّ (لا خصم، لا كذب)")
ok(validateListing({ ...good, original_price: null }).length === 0, "سعر أصلي null يمرّ")
ok(validateListing({ ...good, original_price: 0 }).length === 0, "سعر أصلي صفر يعني لا خصم — يمرّ")
ok(fieldsOf({ ...good, original_price: -1 }).includes("original_price"), "سعر أصلي سالب يُرفض")

// ── المخزون ──
ok(fieldsOf({ ...good, stock: -1 }).includes("stock"), "مخزون سالب يُرفض")
ok(fieldsOf({ ...good, stock: 1.5 }).includes("stock"), "مخزون كسريّ يُرفض")
ok(fieldsOf({ ...good, stock: MAX_STOCK + 1 }).includes("stock"), "مخزون فوق الحدّ يُرفض")
ok(validateListing({ ...good, stock: 0 }).length === 0, "مخزون صفر يمرّ — نفاد مشروع")

// ── التعديل الجزئي ──
ok(validateListing({ price: 50 }, { partial: true }).length === 0, "تعديل السعر وحده يمرّ")
ok(validateListing({ stock: 3 }, { partial: true }).length === 0, "تعديل المخزون وحده يمرّ")
ok(fieldsOf({ price: -1 }, true).includes("price"), "التعديل الجزئي ما زال يرفض سعراً سالباً")
ok(validateListing({}, { partial: true }).length === 0, "تعديل فارغ يمرّ")
ok(fieldsOf({}).includes("name") && fieldsOf({}).includes("price"),
   "الإنشاء الفارغ يشكو من الاسم والسعر معاً")

// ── نهاية العرض ──
ok(fieldsOf({ ...good, deal_ends_at: "not-a-date" }).includes("deal_ends_at"), "تاريخ فاسد يُرفض")
ok(validateListing({ ...good, deal_ends_at: new Date(Date.now() + 864e5).toISOString() }).length === 0,
   "تاريخ صالح يمرّ")
ok(validateListing({ ...good, deal_ends_at: null }).length === 0, "تاريخ null يمرّ")

// ── رسائل مفهومة ──
const msg = firstProblem(validateListing({ ...good, price: 20, original_price: 10 }))
ok(!!msg && msg.includes("discount"), "رسالة الخصم المُلفَّق تشرح السبب")

console.log(`نجح ${pass} · فشل ${fail}`)
if (fail) process.exit(1)
