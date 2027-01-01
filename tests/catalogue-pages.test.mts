// دمج صفحات الكتالوج: لا تكرار ولا ضياع
import { mergePages } from "../lib/dabia/catalogue"
let ok = 0, bad = 0
const t = (n: string, c: boolean) => { c ? ok++ : bad++; console.log(c ? "✅" : "❌", n) }
const p = (id: number, name = `p${id}`, price = id, sellerUserId?: string) => ({ id, name, price, sellerUserId })
t("بلا صفحات = قائمة فارغة", mergePages([]).length === 0)
t("الترتيب محفوظ عبر الصفحات", mergePages([[p(3, "a", 1, "s"), p(2, "b", 1, "s")], [p(1, "c", 1, "s")]]).map(x => x.id).join() === "3,2,1")
t("المنتج المكرّر بين صفحتين يظهر مرّة", mergePages([[p(3), p(2)], [p(2), p(1)]]).length === 3)
t("نسخة بذرة في صفحة لاحقة تُخفى", mergePages([[p(9, "Watch", 299)], [p(3, "Watch", 299)]]).length === 1)
t("بائعان بالاسم والسعر نفسيهما يبقيان", mergePages([[p(9, "Watch", 299, "1")], [p(3, "Watch", 299, "2")]]).length === 2)
console.log(`نجح ${ok} · فشل ${bad}`)
if (bad) process.exit(1)
