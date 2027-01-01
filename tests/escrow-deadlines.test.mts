// اختبارات مُهَل الضمان — على القواعد المشحونة نفسها، لا على نسخة منها.
import { escrowVerdict, escrowCountdown, firstReached, hasShipped, ESCROW_DAYS } from "../lib/dabia/escrow.js"

const DAY = 86_400_000
const NOW = Date.parse("2027-01-01T12:00:00Z")
const ago = (d: number) => new Date(NOW - d * DAY).toISOString()

let pass = 0, fail = 0
function check(name: string, got: unknown, want: unknown) {
  const ok = JSON.stringify(got) === JSON.stringify(want)
  if (ok) { pass++; console.log(`  ✅ ${name}`) }
  else { fail++; console.log(`  ❌ ${name}\n      توقّعت: ${JSON.stringify(want)}\n      وجدت:   ${JSON.stringify(got)}`) }
}

console.log("\n═══ مُهَل الضمان ═══\n")

// ── الجمود الأول: مشترٍ لا يؤكّد أبداً ──────────────────────────────────────
check("سُلّم قبل 8 أيام بلا تأكيد → يُحرَّر",
  escrowVerdict({ escrow_status: "held", created_at: ago(20),
    status_history: [{ status: "delivered", at: ago(8) }] }, NOW).action, "release")

check("سُلّم قبل 6 أيام → ما زال محجوزاً",
  escrowVerdict({ escrow_status: "held", created_at: ago(20),
    status_history: [{ status: "delivered", at: ago(6) }] }, NOW).action, "hold")

check("على الحدّ تماماً (7 أيام) → يُحرَّر",
  escrowVerdict({ escrow_status: "held", created_at: ago(20),
    status_history: [{ status: "delivered", at: ago(ESCROW_DAYS.confirmWindow) }] }, NOW).action, "release")

// ── الجمود الثاني: بائع لا يشحن أبداً ──────────────────────────────────────
check("لم يُشحن بعد 11 يوماً → يُسترَدّ",
  escrowVerdict({ escrow_status: "held", created_at: ago(11), status_history: [] }, NOW).action, "refund")

check("لم يُشحن بعد 9 أيام → ما زال محجوزاً",
  escrowVerdict({ escrow_status: "held", created_at: ago(9), status_history: [] }, NOW).action, "hold")

check("شُحن في اليوم الثاني ولم يصل بعد 30 يوماً → محجوز، لا مهلة تخمينية",
  escrowVerdict({ escrow_status: "held", created_at: ago(30),
    status_history: [{ status: "shipped", at: ago(28) }] }, NOW),
  { action: "hold", reason: "shipped, awaiting delivery", dueAt: null })

// ── النزاع يوقف كل الساعات ─────────────────────────────────────────────────
check("نزاع مفتوح يمنع التحرير التلقائي رغم مرور المهلة",
  escrowVerdict({ escrow_status: "held", created_at: ago(40),
    status_history: [{ status: "delivered", at: ago(30) }], has_open_dispute: true }, NOW).action, "hold")

check("نزاع مفتوح يمنع الاسترداد التلقائي أيضاً",
  escrowVerdict({ escrow_status: "held", created_at: ago(40),
    status_history: [], has_open_dispute: true }, NOW).action, "hold")

// ── لا يُحرَّر ما ليس محجوزاً ───────────────────────────────────────────────
for (const st of ["released", "refunded", null, undefined]) {
  check(`escrow_status = ${st} → لا حركة`,
    escrowVerdict({ escrow_status: st as any, created_at: ago(99),
      status_history: [{ status: "delivered", at: ago(99) }] }, NOW).action, "hold")
}

// ── أوّل بلوغ لا آخره: إعادة الضبط لا تُمدّد المهلة ─────────────────────────
check("تكرار «سُلّم» يُحتسب من الأول",
  firstReached([{ status: "delivered", at: ago(9) }, { status: "delivered", at: ago(1) }], "delivered"),
  Date.parse(ago(9)))

check("بائع يُعيد الحالة لا يُعيد الساعة",
  escrowVerdict({ escrow_status: "held", created_at: ago(30),
    status_history: [{ status: "delivered", at: ago(9) }, { status: "delivered", at: ago(1) }] }, NOW).action,
  "release")

// ── كشف الشحن ──────────────────────────────────────────────────────────────
check("in_transit يُحتسب شحناً", hasShipped([{ status: "in_transit", at: ago(1) }]), true)
check("confirmed ليس شحناً",    hasShipped([{ status: "confirmed",  at: ago(1) }]), false)
check("سجلّ فارغ ليس شحناً",     hasShipped([]), false)
check("سجلّ مفقود ليس شحناً",    hasShipped(null), false)

// ── مدخلات تالفة لا تُحرّك مالاً ────────────────────────────────────────────
check("تاريخ غير صالح في السجلّ → لا تحرير",
  escrowVerdict({ escrow_status: "held", created_at: ago(20),
    status_history: [{ status: "delivered", at: "not-a-date" }] }, NOW).action, "hold")

check("بلا تاريخ إنشاء ولا شحن → لا استرداد أعمى",
  escrowVerdict({ escrow_status: "held", created_at: null, status_history: [] }, NOW).action, "hold")

// ── العدّاد المعروض ────────────────────────────────────────────────────────
check("يتبقّى يومان",
  escrowCountdown(escrowVerdict({ escrow_status: "held", created_at: ago(20),
    status_history: [{ status: "delivered", at: ago(5) }] }, NOW), NOW), "2 days left")

check("مفرد صحيح",
  escrowCountdown(escrowVerdict({ escrow_status: "held", created_at: ago(20),
    status_history: [{ status: "delivered", at: ago(6) }] }, NOW), NOW), "1 day left")

check("بلا مهلة → بلا عدّاد",
  escrowCountdown({ action: "hold", reason: "x", dueAt: null }, NOW), null)


// ── النزاع يُسكت العدّاد، لا يُبطئه ───────────────────────────────────
// صنف العطل الذي أصاب صفحة الطلبات: has_open_dispute ليس عموداً على
// orders — المسح يحسبه من order_disputes — فوصل undefined إلى الصفحة،
// فظلّ العدّاد يعدّ نحو «سيُحرَّر للبائع» والمال مُجمَّد فعلاً.
{
  const delivered = {
    created_at: ago(9),
    escrow_status: "held",
    status: "delivered",
    status_history: [{ status: "delivered", at: ago(5) }],
  }
  const free = escrowVerdict(delivered as any, NOW)
  check("بلا نزاع: ثمّة عدّاد", escrowCountdown(free, NOW) !== null, true)

  const frozen = escrowVerdict({ ...delivered, has_open_dispute: true } as any, NOW)
  check("نزاع مفتوح: القرار حجز", frozen.action, "hold")
  check("نزاع مفتوح: لا عدّاد إطلاقاً", escrowCountdown(frozen, NOW), null)

  // القيمة الغائبة يجب ألّا تُقرأ نزاعاً — وهو ما جعل العطل صامتاً
  const absent = escrowVerdict({ ...delivered, has_open_dispute: undefined } as any, NOW)
  check("has_open_dispute غائبة = كأنها false", absent.action, free.action)
}

console.log(`\nنجح ${pass} · فشل ${fail}\n`)
process.exit(fail ? 1 : 0)
