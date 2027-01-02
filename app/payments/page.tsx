"use client"
import { useTranslation } from "@/hooks/use-translation"
import { useState } from "react"
import Link from "next/link"
import useSWR from "swr"
import { ArrowDownLeft, ArrowUpRight, ChevronDown, Copy, Loader2, Receipt } from "lucide-react"
import SignedOut from "@/components/signed-out"
import { Notice, PageShell, Tabs } from "@/components/page-shell"
import { useUserAuth } from "@/hooks/use-user-auth"
import { finishPayment } from "@/lib/pi-pay"
import { storeApi } from "@/lib/dabia/store-api"
import { PLANS, type PlanTier } from "@/lib/dabia/plans"

type Paid = { pi_payment_id: string; kind: "order" | "subscription"; amount: number; status: string; txid: string | null; quantity: number | null; unit_price: number | null; discount: number; tier: PlanTier | null; months: number | null; order_id: number | null; period_end: string | null; created_at: string; product_name: string | null; seller_name: string | null; saving: boolean }
type Received = { id: number; order_id: number; amount: number; kind: "refund" | "sale"; status: string; txid: string | null; created_at: string; settled_at: string | null }
const pi = (n: number | string) => `${Number(n).toLocaleString("en-US", { maximumFractionDigits: 4 })}π`
const date = (s: string) => new Date(s).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })

const PAID: Record<string, [string, string]> = {
  fulfilled: ["Paid", "text-emerald-400 bg-emerald-400/10"], open: ["Not finished", "text-amber-400 bg-amber-400/10"],
  cancelled: ["Cancelled", "text-muted-foreground bg-secondary"], failed: ["Failed", "text-red-400 bg-red-400/10"],
}
const Line = ({ k, v, mono, raw }: { k: string; v: string; mono?: boolean; raw?: boolean }) => (
  <div className="flex items-start justify-between gap-4 py-1.5 text-[12px]">
    <span className="shrink-0 text-muted-foreground">{k}</span>
    <span className={`min-w-0 break-all text-end font-semibold ${mono ? "font-mono text-[11px]" : ""}`} translate={raw || mono ? "no" : undefined}><bdi dir={/^−/.test(v) ? "ltr" : undefined}>{v}</bdi></span>
  </div>
)

function PaidRow({ p, onChange }: { p: Paid; onChange: () => void }) {
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [copied, setCopied] = useState(false)
  const plan = p.tier ? PLANS[p.tier].name : ""
  const title = p.kind === "subscription" ? plan : p.product_name ?? "Order"
  const [label, style] = PAID[p.status] ?? PAID.open
  const check = async () => {
    setBusy(true); setMsg(null)
    const r = await finishPayment(p.pi_payment_id)
    setBusy(false)
    setMsg(!r.ok ? { ok: false, text: r.error || "Could not check this payment. Please try again." }
      : { ok: true, text: r.cancelled ? "Nothing was charged. This payment is closed." : "This payment is now complete." })
    if (r.ok) onChange()
  }
  const copy = () => {
    const rows = ["Dabia receipt", title, `Amount: ${pi(p.amount)}`, `Date: ${date(p.created_at)}`, `Payment ID: ${p.pi_payment_id}`, p.txid && `Transaction: ${p.txid}`].filter(Boolean)
    navigator.clipboard?.writeText(rows.join("\n")).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500) }).catch(() => {})
  }
  return (
    <article className="rounded-2xl border border-border bg-card">
      <button onClick={() => setOpen((v) => !v)} aria-expanded={open} className="flex w-full items-center gap-3 p-3.5 text-start">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-secondary"><ArrowUpRight className="h-4 w-4 text-muted-foreground" /></span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13px] font-bold" translate={p.kind === "order" ? "no" : undefined}>{title}</span>
          <span className="block text-[11px] text-muted-foreground" translate="no"><bdi>{date(p.created_at)}</bdi></span>
        </span>
        <span className="shrink-0 text-end">
          <span className="block text-[14px] font-black">{pi(p.amount)}</span>
          <span className={`mt-0.5 inline-block rounded-full px-2 py-0.5 text-[10px] font-bold ${style}`}>{label}</span>
        </span>
        <ChevronDown className={`h-4 w-4 shrink-0 text-muted-foreground transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div className="border-t border-border px-3.5 pb-3.5 pt-2">
          {p.kind === "order" ? <>
            {p.seller_name && <Line k="Seller" v={p.seller_name} raw />}
            {p.unit_price != null && <Line k="Unit price" v={pi(p.unit_price)} />}
            {p.quantity != null && <Line k="Quantity" v={String(p.quantity)} />}
            {Number(p.discount) > 0 && <Line k="Coupon discount" v={`−${pi(p.discount)}`} />}
          </> : <>
            {p.months != null && <Line k="Period" v={p.months === 1 ? "1 month" : `${p.months} months`} />}
            {p.period_end && <Line k="Paid until" v={date(p.period_end)} raw />}
          </>}
          <Line k="Total" v={pi(p.amount)} />
          <Line k="Payment ID" v={p.pi_payment_id} mono />
          {p.txid && <Line k="Transaction" v={p.txid} mono />}
          {p.status === "open" && <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">{p.saving ? "Your payment arrived and is safe. Dabia is finishing it." : "This payment was not finished. Check it now, or leave it and Dabia will settle it within a day."}</p>}
          {msg && <div className="mt-2"><Notice kind={msg.ok ? "ok" : "bad"}>{msg.text}</Notice></div>}
          <div className="mt-3 flex gap-2">
            {p.status === "open" && <button onClick={check} disabled={busy} className="btn-primary flex min-h-10 flex-1 items-center justify-center rounded-xl text-[12px] font-bold text-black disabled:opacity-50">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : "Check now"}</button>}
            {p.order_id && <Link href="/orders" className="flex min-h-10 flex-1 items-center justify-center rounded-xl border border-border text-[12px] font-bold">View order</Link>}
            <button onClick={copy} className="flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-xl border border-border text-[12px] font-bold"><Copy className="h-3.5 w-3.5" /><span>{copied ? "Copied ✓" : "Copy receipt"}</span></button>
          </div>
        </div>
      )}
    </article>
  )
}

export default function PaymentsPage() {
  useTranslation()
  const { user, loading: authLoading } = useUserAuth()
  const [tab, setTab] = useState<"paid" | "received">("paid")
  const { data, isLoading, mutate } = useSWR(user?.id ? ["dabia-payments", user.id] : null, () => storeApi<{ paid: Paid[]; received: Received[] }>("payments"))
  if (!user && !authLoading) return <SignedOut icon={Receipt} title="Payments" description="Everything you paid on Dabia, and everything on its way to you." points={["A receipt for every payment", "Refunds and sales, with their Pi transaction"]} />
  const paid = data?.ok ? data.paid : [], received = data?.ok ? data.received : []
  return (
    <PageShell title="Payments">
      <Tabs value={tab} onChange={setTab} items={[{ key: "paid", label: "You paid" }, { key: "received", label: "You receive" }]} />
      {data && !data.ok && <Notice kind="bad">{data.error}</Notice>}
      {isLoading || authLoading ? <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
        : (tab === "paid" ? paid : received).length === 0 ? (
          <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-border px-6 py-14 text-center">
            <Receipt className="h-8 w-8 text-muted-foreground/40" />
            <p className="text-sm font-bold">No payments yet</p>
            <p className="text-[12px] text-muted-foreground">{tab === "paid" ? "Orders and plans you pay for appear here with a receipt." : "Money from your sales and your refunds appears here."}</p>
          </div>
        ) : tab === "paid" ? paid.map((p) => <PaidRow key={p.pi_payment_id} p={p} onChange={() => mutate()} />)
          : received.map((r) => (
            <article key={r.id} className="flex items-center gap-3 rounded-2xl border border-border bg-card p-3.5">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-400/10"><ArrowDownLeft className="h-4 w-4 text-emerald-400" /></span>
              <div className="min-w-0 flex-1">
                <p className="text-[13px] font-bold">{r.kind === "refund" ? "Refund" : "Sale"}</p>
                <p className="text-[11px] text-muted-foreground" translate="no"><bdi>{`${date(r.created_at)} · #${r.order_id}`}</bdi></p>
                {r.txid && <p className="truncate font-mono text-[10px] text-muted-foreground" translate="no">{r.txid}</p>}
              </div>
              <div className="shrink-0 text-end">
                <p className="text-[14px] font-black text-emerald-400">{pi(r.amount)}</p>
                <p className="text-[10px] font-bold text-muted-foreground">{r.status === "settled" ? "Sent to your wallet" : "On its way"}</p>
              </div>
            </article>
          ))}
    </PageShell>
  )
}
