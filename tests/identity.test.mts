// اختبارات الهويّة المكرّرة — الأرقام من حالة حقيقية قيست في الإنتاج
import { pickAccount, linkedAccountIds } from "../lib/dabia/identity"

let pass = 0, fail = 0
function check(name: string, got: unknown, want: unknown) {
  if (JSON.stringify(got) === JSON.stringify(want)) { pass++; console.log(`  ✅ ${name}`) }
  else { fail++; console.log(`  ❌ ${name}\n      توقّعت: ${JSON.stringify(want)}\n      وجدت: ${JSON.stringify(got)}`) }
}

const OLD = "uid-old-app", NEW = "uid-new-app"
const rows = [
  { id: 2, username: "pioneer", pi_uid: OLD }, { id: 1, username: "pioneer", pi_uid: OLD },
  { id: 5, username: "pioneer", pi_uid: OLD }, { id: 3, username: "pioneer", pi_uid: OLD },
  { id: 15, username: "pioneer", pi_uid: NEW },
  { id: 20, username: "someone", pi_uid: "uid-x" },
  { id: 21, username: "pioneer", pi_uid: null },
]

console.log("── الحساب الفاعل ──")
check("صفوف مكرّرة لا تعني مجهولاً", pickAccount(rows.filter(r => r.pi_uid === OLD))?.id, 1)
check("صفّ لاحق ينتحل uid غيره لا يستولي", pickAccount([{ id: 7, pi_uid: OLD }, { id: 900, pi_uid: OLD }])?.id, 7)
check("المقارنة رقمية لا نصّية", pickAccount([{ id: "10" }, { id: "9" }])?.id, "9")
check("لا صفوف", pickAccount([]), null)
check("null", pickAccount(null), null)

console.log("── حسابات الشخص الواحد ──")
check("uid جديد + اسم Pi مُثبَت يجمع القديم", linkedAccountIds(rows, NEW, "pioneer").sort(), ["1", "15", "2", "3", "5"])
check("بلا اسم من Pi: نفس الـuid فقط", linkedAccountIds(rows, NEW, null), ["15"])
check("حساب لم يأتِ من Pi لا يُطابَق بالاسم", linkedAccountIds(rows, NEW, "pioneer").includes("21"), false)
check("شخص آخر لا يدخل", linkedAccountIds(rows, NEW, "pioneer").includes("20"), false)
check("الاسم حسّاس لحالة الأحرف", linkedAccountIds(rows, "uid-z", "PIONEER"), [])
check("uid فارغ لا يملك شيئاً", linkedAccountIds(rows, "", "pioneer"), [])

console.log(`\nنجح ${pass} · فشل ${fail}`)
process.exit(fail ? 1 : 0)
