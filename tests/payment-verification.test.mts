// ═══════════════════════════════════════════════════════════════════════════
// اختبار التحقّق من الدفع — الحاجز الوحيد بين البضاعة والسرقة
//
//   PI_API_KEY=test-key npx tsx tests/payment-verification.test.mts
//
// يختبر الكود المنشور نفسه (lib/dabia/pi-platform) بـ fetch مُزيَّف، لا نسخة
// منه. المفتاح يُقرأ وقت تحميل الوحدة، فلا بدّ أن يأتي من البيئة لا من سطر
// داخل الملفّ: الاستيراد مرفوع فوقه.
//
// كل حالة هنا كانت ممكنة فعلاً قبل هذا العمل: الطلب كان يُنشأ من جسم الطلب
// وحده، و pi_tx_id حقل نصّي حرّ لا يتحقّق منه أحد.
// ═══════════════════════════════════════════════════════════════════════════
import { verifyPaymentForOrder } from "../lib/dabia/pi-platform"

const base = {
  identifier: "pay_1", user_uid: "pioneer_A", amount: 100,
  metadata: { productId: 7 },
  status: { developer_approved: true, transaction_verified: true, developer_completed: true,
            cancelled: false, user_cancelled: false },
  transaction: { txid: "TX1", verified: true },
}
const stub = (p: any) => { (globalThis as any).fetch = async () =>
  p === null ? ({ ok: false, json: async () => ({}) } as any)
             : ({ ok: true,  json: async () => p } as any) }

let pass = 0, fail = 0
const t = async (name: string, payment: any, args: any, wantOk: boolean, wantStatus?: number) => {
  stub(payment)
  const r: any = await verifyPaymentForOrder({
    paymentId: "pay_1", buyerPiUid: "pioneer_A", productId: 7, requiredAmount: 100, ...args })
  const ok = r.ok === wantOk && (wantStatus === undefined || r.status === wantStatus)
  console.log(`${ok ? "✅" : "❌"} ${name}${ok ? "" : `  →  ${JSON.stringify(r)}`}`)
  ok ? pass++ : fail++
}

async function run() {
  await t("دفعة سليمة تُقبل", base, {}, true)
  await t("لا معرّف دفعة → 402", base, { paymentId: "" }, false, 402)
  await t("Pi لا يعرف الدفعة → 402", null, {}, false, 402)
  await t("دفعة ملغاة → 409", {...base, status:{...base.status, cancelled:true}}, {}, false, 409)
  await t("لم تكتمل → 402", {...base, status:{developer_completed:false, transaction_verified:false}}, {}, false, 402)
  await t("دفعة شخص آخر → 403", {...base, user_uid:"pioneer_B"}, {}, false, 403)
  await t("منتج مختلف → 409", {...base, metadata:{productId:99}}, {}, false, 409)
  await t("مبلغ أقلّ → 402", {...base, amount: 99.5}, {}, false, 402)
  await t("مبلغ أقلّ بقليل جداً → 402", {...base, amount: 99.999}, {}, false, 402)
  await t("مبلغ مطابق تماماً يُقبل", {...base, amount: 100}, {}, true)
  await t("فرق عشري مجهري يُقبل", {...base, amount: 99.9999999}, {}, true)
  await t("مبلغ أكبر يُقبل", {...base, amount: 150}, {}, true)
  await t("كمية ×3 تتطلّب ×3", base, { requiredAmount: 300 }, false, 402)
  await t("بلا metadata يُقبل (المبلغ يحكم)", {...base, metadata: undefined}, {}, true)

    console.log(`\nنجح ${pass} · فشل ${fail}`)
  process.exit(fail ? 1 : 0)

}
run()
