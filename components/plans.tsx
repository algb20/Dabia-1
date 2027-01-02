"use client"
// ── الباقات: اختيار المدّة، الدفع، التجديد، وطلب العلامة الرسمية ──────────────
import { useState } from "react"
import Link from "next/link"
import useSWR from "swr"
import { Building, CheckCircle2, Clock, Crown, Loader2 } from "lucide-react"
import { Notice } from "@/components/page-shell"
import { usePlan } from "@/hooks/use-plan"
import { payWithPi } from "@/lib/pi-pay"
import { storeApi } from "@/lib/dabia/store-api"
import { PLAN_MONTHS, PLANS, planEnd, planProblem, planTotal, type PlanTier } from "@/lib/dabia/plans"

const date = (d: Date | string) => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })
const STYLE = { pro: { Icon: Crown, box: "border-amber-400/30 bg-amber-400/5", ink: "text-amber-400" }, enterprise: { Icon: Building, box: "border-blue-400/30 bg-blue-400/5", ink: "text-blue-400" } } as const
type Application = { brand_name: string; website: string; status: "pending" | "approved" | "rejected"; review_note: string | null }

export function BrandApplication({ userId }: { userId: string }) {
  const { data, mutate } = useSWR(["dabia-brand", userId], () => storeApi<{ application: Application | null }>("brand"))
  const [f, setF] = useState({ brandName: "", website: "", note: "" })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const a = data?.ok ? data.application : null
  if (!data) return <div className="h-16 rounded-xl skeleton-shimmer" />
  if (!data.ok) return <Notice kind="bad">{data.error}</Notice>
  if (a?.status === "approved") return <Notice kind="ok">Your brand is approved. You can activate the Official Brand plan.</Notice>
  if (a?.status === "pending") return (
    <p className="flex items-start gap-2 rounded-xl border border-blue-400/25 bg-blue-400/10 px-3 py-2.5 text-[12px] text-blue-400"><Clock className="mt-0.5 h-3.5 w-3.5 shrink-0" /><span>Your application is under review. We will notify you here.</span></p>
  )
  const send = async () => {
    setBusy(true); setError("")
    const r = await storeApi("brandApply", f)
    setBusy(false)
    if (r.ok) mutate(); else setError(r.error)
  }
  return (
    <div className="space-y-2">
      {a?.status === "rejected" && <Notice kind="bad">{a.review_note || "Your last application was not approved. Correct the details and apply again."}</Notice>}
      <input value={f.brandName} onChange={(e) => setF((v) => ({ ...v, brandName: e.target.value }))} maxLength={60} placeholder="Brand name" aria-label="Brand name" className="w-full rounded-xl input-field px-3 py-2.5 text-sm" />
      <input value={f.website} onChange={(e) => setF((v) => ({ ...v, website: e.target.value }))} maxLength={200} inputMode="url" placeholder="Official website (https://…)" aria-label="Official website (https://…)" className="w-full rounded-xl input-field px-3 py-2.5 text-sm" />
      <textarea value={f.note} onChange={(e) => setF((v) => ({ ...v, note: e.target.value }))} maxLength={600} rows={2} placeholder="How are you connected to the brand? (optional)" aria-label="How are you connected to the brand? (optional)" className="w-full resize-none rounded-xl input-field px-3 py-2.5 text-sm" />
      {error && <Notice kind="bad">{error}</Notice>}
      <button onClick={send} disabled={busy || !f.brandName.trim() || !f.website.trim()} className="flex min-h-11 w-full items-center justify-center rounded-xl border border-blue-400/30 bg-blue-400/10 text-[12px] font-bold text-blue-400 disabled:opacity-50">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : "Send application"}</button>
    </div>
  )
}

export function Plans({ userId }: { userId: string }) {
  const { plan, refresh } = usePlan(userId)
  const { data: brand } = useSWR(["dabia-brand", userId], () => storeApi<{ application: Application | null }>("brand"))
  const approved = !!brand?.ok && brand.application?.status === "approved"
  const [months, setMonths] = useState<(typeof PLAN_MONTHS)[number]>(1)
  const [busy, setBusy] = useState<PlanTier | null>(null)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)

  const buy = async (tier: PlanTier) => {
    setBusy(tier); setMsg(null)
    const r = await payWithPi({ plan: { tier, months } }, { memo: `Dabia ${PLANS[tier].name}`, expected: planTotal(tier, months) })
    setBusy(null)
    setMsg(r.ok ? { ok: true, text: r.periodEnd ? `Your plan is active until ${date(r.periodEnd)}.` : "Your plan is active." } : { ok: !!r.earlier, text: r.error })
    refresh()
  }
  return (
    <div className="space-y-3">
      {plan && (
        <div className="flex items-center gap-3 rounded-2xl border border-emerald-400/25 bg-emerald-400/5 p-3.5">
          <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-400" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold">{PLANS[plan.tier].name}</p>
            <p className="text-[11px] text-muted-foreground">{`Paid until ${date(plan.expires_at)}`}</p>
          </div>
          <Link href="/payments" className="flex min-h-10 items-center rounded-xl border border-border px-3 text-[12px] font-bold">Receipts</Link>
        </div>
      )}

      <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Period">
        {PLAN_MONTHS.map((m) => (
          <button key={m} role="radio" aria-checked={months === m} onClick={() => setMonths(m)} disabled={!!busy}
            className={`min-h-11 rounded-xl border text-[12px] font-bold ${months === m ? "border-teal-500 bg-teal-500/10" : "border-border text-muted-foreground"}`}>{m === 1 ? "1 month" : `${m} months`}</button>
        ))}
      </div>

      {(["pro", "enterprise"] as const).map((tier) => {
        const { Icon, box, ink } = STYLE[tier], p = PLANS[tier], total = planTotal(tier, months)
        const renew = plan?.tier === tier, blocked = planProblem(plan, tier, approved)
        return (
          <section key={tier} className={`space-y-3 rounded-2xl border p-4 ${box}`}>
            <div className="flex items-start justify-between gap-3">
              <h2 className="flex items-center gap-2 font-bold"><Icon className={`h-5 w-5 ${ink}`} /><span>{p.name}</span></h2>
              <div className="text-end">
                <p className="text-xl font-black">{`${total.toLocaleString("en-US")}π`}</p>
                <p className="text-[11px] text-muted-foreground">{`${p.price}π per month`}</p>
              </div>
            </div>
            <ul className="space-y-1.5">
              {p.features.map((f) => <li key={f} className="flex items-start gap-2 text-[12px] leading-snug"><CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" /><span>{f}</span></li>)}
            </ul>
            {tier === "enterprise" && !approved ? <BrandApplication userId={userId} /> : blocked ? <p className="text-[12px] text-muted-foreground">{blocked}</p> : (
              <>
                <p className="text-[11px] text-muted-foreground">{`Paid until ${date(planEnd(plan, tier, months))}`}</p>
                <button onClick={() => buy(tier)} disabled={!!busy} className="btn-primary flex min-h-11 w-full items-center justify-center gap-2 rounded-xl text-sm font-bold text-black disabled:opacity-50">
                  {busy === tier ? <><Loader2 className="h-4 w-4 animate-spin" /><span>Processing…</span></> : <span>{renew ? `Add ${months === 1 ? "1 month" : `${months} months`} · Pay ${total}π` : plan ? `Switch · Pay ${total}π` : `Activate · Pay ${total}π`}</span>}
                </button>
              </>
            )}
          </section>
        )
      })}
      {msg && <Notice kind={msg.ok ? "ok" : "bad"}>{msg.text}</Notice>}
      <p className="text-[11px] leading-relaxed text-muted-foreground">One payment for the period you choose. Nothing renews by itself. Renewing early adds to the time you have left, and switching plans turns the time left into time on the new plan.</p>
    </div>
  )
}
