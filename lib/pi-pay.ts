// ═══════════════════════════════════════════════════════════════════════════
// الدفع من المتصفّح — مسار واحد للشراء وللباقات.
//
//   sign in (finishes any interrupted payment) → quote → Pi.createPayment
//   → approve → complete
//
// The amount sent to Pi is the server's own quote, and every refusal reaches
// the screen in words. Nothing here decides anything: the server does.
// ═══════════════════════════════════════════════════════════════════════════
import { authenticatePi, buildAuthHeaders } from "@/lib/dabia/auth-headers"
import { isPiClient } from "@/lib/pi-mode"
import type { OrderQuote } from "@/lib/dabia/checkout"
import type { PlanTier } from "@/lib/dabia/plans"

export type PayRequest =
  | { order: { productId: number; quantity: number; offerId?: number | null; coupon?: string; shipping?: Record<string, string> } }
  | { plan: { tier: PlanTier; months: number } }
export type PayResult =
  | { ok: true; kind: "order" | "subscription"; order?: any; periodEnd?: string }
  | { ok: false; error: string; cancelled?: boolean; /** دفعة سابقة اكتملت الآن بدل الجديدة. */ earlier?: boolean }

export const NEEDS_PI = "Payment works inside Pi Browser. Open Dabia there to pay."
const PATH = "/api/dabia/payments"

async function post(body: object): Promise<{ status: number; out: any }> {
  const r = await fetch(PATH, { method: "POST", headers: await buildAuthHeaders({ withPi: true }), body: JSON.stringify(body) })
  return { status: r.status, out: await r.json().catch(() => null) }
}
const OFFLINE = "No connection. Check your internet and try again."

export async function quoteOrder(order: { productId: number; quantity: number; offerId?: number | null; coupon?: string }): Promise<OrderQuote | { ok: false; error: string }> {
  try {
    const { out } = await post({ action: "quote", order })
    return out?.ok ? out : { ok: false, error: out?.error || "Could not get the price. Please try again." }
  } catch { return { ok: false, error: OFFLINE } }
}

export async function payWithPi(req: PayRequest, opts: { memo: string; expected?: number }): Promise<PayResult> {
  const Pi = typeof window !== "undefined" ? (window as any).Pi : undefined
  if (!Pi?.createPayment || !isPiClient()) return { ok: false, error: NEEDS_PI }

  try {
    const { earlier } = await authenticatePi()
    if (earlier && !earlier.ok) return { ok: false, error: earlier.error || "An earlier payment is still being finished. Try again in a minute." }
    // دُفع من قبل ولم يصل الردّ: إكماله يغني عن دفعة ثانية، فلا نطلبها.
    if (earlier?.kind === "order" || earlier?.kind === "subscription")
      return { ok: false, earlier: true, error: earlier.kind === "order"
        ? "Your earlier payment has just been completed and the order is in My Orders. You have not been charged again."
        : "Your earlier payment has just been completed and your plan is active. You have not been charged again." }
  } catch { return { ok: false, error: "Pi sign-in did not finish. Please try again." } }

  let total: number
  try {
    const { out } = await post({ action: "quote", ...req })
    if (!out?.ok) return { ok: false, error: out?.error || "Could not get the price. Please try again." }
    total = Number(out.total)
  } catch { return { ok: false, error: OFFLINE } }
  if (opts.expected != null && Math.abs(total - opts.expected) > 1e-6)
    return { ok: false, error: `The price is now ${total}π. Check it and try again.` }

  return new Promise<PayResult>((resolve) => {
    let over = false
    const end = (r: PayResult) => { if (!over) { over = true; resolve(r) } }
    const meta = "order" in req ? { kind: "order", productId: req.order.productId } : { kind: "plan", ...req.plan }
    try {
      Pi.createPayment({ amount: total, memo: opts.memo.slice(0, 120), metadata: meta }, {
        onReadyForServerApproval: async (paymentId: string) => {
          // بعد رفض أُبلغ به المشتري لا تُقبل الدفعة نفسها لاحقاً.
          if (over) return
          try {
            const { status, out } = await post({ action: "approve", paymentId, ...req })
            if (out?.ok) return
            if (status >= 500 || status === 429) return   // عابر: Pi تعيد المحاولة كل ثوانٍ
            end({ ok: false, error: out?.error || "Dabia could not accept this payment. You have not been charged." })
          } catch { /* انقطاع: Pi تعيد المحاولة */ }
        },
        onReadyForServerCompletion: async (paymentId: string, txid: string) => {
          let error = "The connection dropped after your payment. It is safe, and Dabia will finish it automatically."
          for (let i = 0; i < 3; i++) {
            try {
              const { out } = await post({ action: "complete", paymentId, txid })
              if (out?.ok) return end({ ok: true, kind: out.kind, order: out.order, periodEnd: out.periodEnd })
              if (out?.error) error = out.error
            } catch { /* محاولة أخرى */ }
            await new Promise((r) => setTimeout(r, 1200 * (i + 1)))
          }
          end({ ok: false, error })
        },
        onCancel: () => end({ ok: false, cancelled: true, error: "Payment cancelled. You have not been charged." }),
        onError: (e: any) => end({ ok: false, error: e?.message || "Pi could not complete the payment." }),
      })
    } catch (e) { end({ ok: false, error: e instanceof Error ? e.message : "Pi could not open the payment." }) }
  })
}

/** «تحقّق الآن» في سجلّ المدفوعات. */
export async function finishPayment(paymentId: string): Promise<{ ok: boolean; cancelled?: boolean; error?: string }> {
  try {
    const { out } = await post({ action: "recover", paymentId })
    return out ?? { ok: false, error: "Could not check this payment. Please try again." }
  } catch { return { ok: false, error: OFFLINE } }
}
