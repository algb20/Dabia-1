// ═══════════════════════════════════════════════════════════════════════════
// اختبارات أمان طابور الدفع — المنطق النقيّ خلف قرارين يخصّان مالاً حقيقياً
//
// الأول: صفٌّ معلّق ليس بذاته إذناً بالدفع. كلا الكاتبين يُدرج الدفعة قبل أن
// يُعلّم الطلب مُحرَّراً، عمداً، كي لا يُستحَقّ مال لمجهول — وهذا يترك نافذةً
// يوجد فيها الصفّ ويفشل التحديث. عندها يبقى الطلب «محجوزاً»، ويستطيع المشتري
// أن يفتح نزاعاً فيُردّ له، وكان الطابور سيدفع للبائع أيضاً: نفس الـPi مرّتين.
//
// الثاني: تكرار الإدراج على الفهرس الفريد ليس فشلاً، بل مسحاً يُعيد محاولة
// طلبٍ كُتب صفُّه سابقاً وفشل تحديثه. اعتباره فشلاً جمّد الحالة للأبد.
// ═══════════════════════════════════════════════════════════════════════════

let pass = 0, fail = 0
function check(name: string, got: unknown, want: unknown) {
  if (JSON.stringify(got) === JSON.stringify(want)) { pass++; console.log(`  ✅ ${name}`) }
  else { fail++; console.log(`  ❌ ${name}\n      توقّعت: ${JSON.stringify(want)}\n      وجدت: ${JSON.stringify(got)}`) }
}

// ── نفس المرشِّح المطبَّق في المُصرِّف ────────────────────────────────
type Payout = { id: number; order_id: number; amount: number; payee_user_id?: number | null }
function splitPayable(pending: Payout[], releasedOrderIds: number[], refundedOrderIds: number[] = []) {
  const stateOf = new Map<number, string>()
  releasedOrderIds.forEach(id => stateOf.set(id, "released"))
  refundedOrderIds.forEach(id => stateOf.set(id, "refunded"))
  const payable = pending.filter(p => {
    const want = p.payee_user_id ? "refunded" : "released"
    return stateOf.get(p.order_id) === want
  })
  return { payable, withheld: pending.length - payable.length }
}

const owedOf = (rows: Payout[]) => Number(rows.reduce((s, p) => s + Number(p.amount ?? 0), 0).toFixed(7))

// ── المرشِّح ──
{
  const q: Payout[] = [
    { id: 1, order_id: 10, amount: 29 },   // طلبه مُحرَّر
    { id: 2, order_id: 11, amount: 50 },   // طلبه ما زال محجوزاً ← الخطر
    { id: 3, order_id: 12, amount: 7.5 },  // مُحرَّر
  ]
  const r = splitPayable(q, [10, 12])
  check("يُدفع للمُحرَّر فقط", r.payable.map(p => p.id), [1, 3])
  check("يُحتجَز ما طلبه محجوز", r.withheld, 1)
  check("المستحقّ يُحسب على المدفوع لا المعلّق", owedOf(r.payable), 36.5)

  check("لا طلب مُحرَّر = لا دفع", splitPayable(q, []).payable.length, 0)
  check("كلّها مُحرَّرة = كلّها تُدفع", splitPayable(q, [10, 11, 12]).payable.length, 3)
  check("طابور فارغ لا ينهار", splitPayable([], [10]), { payable: [], withheld: 0 })

  // طلب مُلغى أو مردود لا يظهر في قائمة المُحرَّر، فلا يُدفع
  check("طلب مردود لا يُدفع", splitPayable([{ id: 9, order_id: 99, amount: 1 }], [10]).payable.length, 0)
}

// ── التعافي من تكرار الإدراج ──
{
  // المسح: 23505 تعني أنّ الصفّ موجود، فالمال مستحقّ لصاحبه — نُكمل للتحديث
  const shouldSkip = (code: string | undefined) => code !== undefined && code !== "23505"
  check("خطأ حقيقي يُوقف الدفعة", shouldSkip("42P01"), true)   // جدول غير موجود
  check("تكرار الفهرس الفريد لا يوقفها", shouldSkip("23505"), false)
  check("بلا خطأ لا يوقفها", shouldSkip(undefined), false)
  check("خطأ صلاحيات يوقفها", shouldSkip("42501"), true)
}

// ── الطرفان معاً: النافذة مغلقة من الجهتين ──
{
  // السيناريو كاملاً: أُدرجت الدفعة، فشل التحديث، الطلب محجوز
  const queued: Payout[] = [{ id: 1, order_id: 10, amount: 29 }]
  const stillHeld = splitPayable(queued, [])            // لا يُدفع ✅
  check("بعد فشل التحديث: لا يُدفع", stillHeld.payable.length, 0)
  check("بعد فشل التحديث: يُحتجَز لا يُلغى", stillHeld.withheld, 1)

  // المسح التالي يتعافى ويُحرّر الطلب، فيصير قابلاً للدفع
  const afterRecovery = splitPayable(queued, [10])
  check("بعد تعافي المسح: يُدفع", afterRecovery.payable.map(p => p.id), [1])
  check("ولا يُدفع مرّتين — صفٌّ واحد للطلب", afterRecovery.payable.length, 1)
}


// ── الاتّجاه: الاسترداد كان تغييرَ حالةٍ بلا حركة مال ─────────────────
// الطلب يقول «مردود»، والمشتري يصله إشعار، والـPi لا يتحرّك. الاسترداد يمرّ
// بنفس الطابور الآن، فالحالة التي تُجيز الدفع تختلف باختلاف المستفيد.
{
  const toSeller: Payout = { id: 1, order_id: 10, amount: 29 }
  const toBuyer:  Payout = { id: 2, order_id: 11, amount: 50, payee_user_id: 7 }

  const r = splitPayable([toSeller, toBuyer], [10], [11])
  check("دفعة البائع ودفعة المشتري كلتاهما تُدفعان", r.payable.map(p => p.id), [1, 2])

  // الخطأ الذي كان سيحدث لو فحصتُ released وحدها
  check("فحص released وحدها كان سيحتجز كل استرداد",
        splitPayable([toBuyer], [], []).withheld, 1)
  check("استرداد على طلب مُحرَّر لا يُدفع",
        splitPayable([toBuyer], [11], []).payable.length, 0)
  check("دفعة بائع على طلب مردود لا تُدفع",
        splitPayable([toSeller], [], [10]).payable.length, 0)
  check("payee_user_id = null يعني البائع",
        splitPayable([{ ...toSeller, payee_user_id: null }], [10], []).payable.length, 1)
}

console.log(`\nنجح ${pass} · فشل ${fail}\n`)
process.exit(fail ? 1 : 0)
