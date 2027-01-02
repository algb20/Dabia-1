"use client"
import { useTranslation } from "@/hooks/use-translation"
import { useState, type ReactNode } from "react"
import Link from "next/link"
import useSWR from "swr"
import { Copy, Crown, Loader2, Percent, Store, Trash2 } from "lucide-react"
import SignedOut from "@/components/signed-out"
import { SalesChart } from "@/components/sales-chart"
import { Notice, PageShell, Tabs } from "@/components/page-shell"
import { useUserAuth } from "@/hooks/use-user-auth"
import { storeApi } from "@/lib/dabia/store-api"
import { couponProblem, type Coupon } from "@/lib/dabia/offers"
import type { basics, details } from "@/lib/dabia/insights"

const pi = (n: number | string) => `${Number(n).toLocaleString("en-US", { maximumFractionDigits: 2 })}π`
const date = (s: string) => new Date(s).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })
const Spin = () => <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
const Card = ({ children, title }: { children: ReactNode; title?: string }) => (
  <section className="space-y-3 rounded-2xl border border-border bg-card p-4">{title && <h2 className="text-[13px] font-black">{title}</h2>}{children}</section>
)
const Tile = ({ label, value, href }: { label: string; value: string; href?: string }) => {
  const body = <><p className="text-[11px] text-muted-foreground">{label}</p><p className="mt-1 text-lg font-black" translate="no">{value}</p></>
  return href ? <Link href={href} className="rounded-2xl border border-border bg-card p-3 active:scale-[0.98]">{body}</Link> : <div className="rounded-2xl border border-border bg-card p-3">{body}</div>
}

function Insights({ uid }: { uid: string }) {
  const { data } = useSWR(["dabia-insights", uid], () => storeApi<{ basics: ReturnType<typeof basics>; details: ReturnType<typeof details> | null }>("insights"))
  if (!data) return <Spin />
  if (!data.ok) return <Notice kind="bad">{data.error}</Notice>
  const { basics: b, details: d } = data
  const change = d && d.previous30 > 0 ? Math.round((d.last30 / d.previous30 - 1) * 100) : null
  return (
    <>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        <Tile label="Sales" value={pi(b.sales)} />
        <Tile label="Held until delivery" value={pi(b.held)} />
        <Tile label="Paid orders" value={String(b.orders)} href="/orders/seller" />
        <Tile label="Waiting to ship" value={String(b.toShip)} href="/orders/seller" />
        <Tile label="Product views" value={b.views.toLocaleString("en-US")} />
        <Tile label="Low or out of stock" value={String(b.low)} href="/products/my" />
      </div>
      {d ? <>
        <Card>
          <div className="flex items-baseline justify-between">
            <p className="text-2xl font-black" translate="no">{pi(d.last30)}</p>
            {change != null && <p className="text-[11px] text-muted-foreground">{change >= 0 ? `Up ${change}% on the 30 days before` : `Down ${-change}% on the 30 days before`}</p>}
          </div>
          <SalesChart days={d.days} />
        </Card>
        <div className="grid grid-cols-3 gap-2">
          <Tile label="Average order" value={pi(d.average)} />
          <Tile label="Buyers" value={String(d.buyers)} />
          <Tile label="Came back" value={String(d.repeatBuyers)} />
        </div>
        <Card title="Your products">
          {d.products.length === 0 ? <p className="text-[12px] text-muted-foreground">No products yet</p> : (
            <table className="w-full text-[12px]">
              <thead><tr className="text-[11px] text-muted-foreground"><th className="pb-2 text-start font-semibold">Product</th><th className="pb-2 text-end font-semibold">Views</th><th className="pb-2 text-end font-semibold">Orders</th><th className="pb-2 text-end font-semibold">Buy rate</th></tr></thead>
              <tbody translate="no">{d.products.map((p) => <tr key={p.id} className="border-t border-border"><td className="max-w-0 truncate py-2 font-semibold" style={{ width: "50%" }}>{p.name}</td><td className="text-end">{p.views}</td><td className="text-end">{p.orders}</td><td className="text-end">{p.rate == null ? "—" : `${p.rate}%`}</td></tr>)}</tbody>
            </table>
          )}
        </Card>
        {d.countries.length > 0 && <Card title="Where orders go">{d.countries.map((c) => <div key={c.name} className="flex justify-between text-[12px]"><span translate="no">{c.name}</span><span className="font-bold">{c.orders}</span></div>)}</Card>}
      </> : (
        <Link href="/?tab=business" className="flex items-center gap-3 rounded-2xl border border-amber-400/25 bg-amber-400/5 p-4">
          <Crown className="h-5 w-5 shrink-0 text-amber-400" />
          <span className="min-w-0 flex-1"><span className="block text-[13px] font-bold">See more with Premium Seller</span><span className="block text-[11px] text-muted-foreground">Daily sales, buy rate per product, repeat buyers and where your orders go.</span></span>
        </Link>
      )}
    </>
  )
}

const EMPTY = { code: "", percent: "10", minTotal: "", maxUses: "", days: "30" }
function Coupons({ uid }: { uid: string }) {
  const { data, mutate } = useSWR(["dabia-coupons", uid], () => storeApi<{ coupons: Coupon[]; limit: number }>("coupons"))
  const [f, setF] = useState(EMPTY)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const create = async () => {
    setBusy(true); setMsg(null)
    const r = await storeApi("couponCreate", f)
    setBusy(false)
    setMsg(r.ok ? { ok: true, text: "Coupon created. Share the code with your buyers." } : { ok: false, text: r.error })
    if (r.ok) { setF(EMPTY); mutate() }
  }
  const remove = async (c: Coupon) => {
    if (!confirm("Delete this coupon?")) return
    const r = await storeApi("couponDelete", { couponId: c.id })
    if (!r.ok) setMsg({ ok: false, text: r.error })
    mutate()
  }
  const field = (k: keyof typeof EMPTY, label: string, hint: string, cls = "") => (
    <label className={`space-y-1 ${cls}`}>
      <span className="block text-[11px] font-semibold text-muted-foreground">{label}</span>
      <input value={f[k]} onChange={(e) => setF((v) => ({ ...v, [k]: k === "code" ? e.target.value.toUpperCase() : e.target.value }))} inputMode={k === "code" ? "text" : "decimal"} placeholder={hint} maxLength={16} className="w-full rounded-xl input-field px-3 py-2.5 text-sm" />
    </label>
  )
  if (!data) return <Spin />
  const list = data.ok ? data.coupons : []
  return (
    <>
      <Card title="New coupon">
        <div className="grid grid-cols-2 gap-2.5">
          {field("code", "Code", "WELCOME10", "col-span-2")}
          {field("percent", "Discount %", "10")}
          {field("days", "Valid for (days)", "No end date")}
          {field("minTotal", "Minimum order (π)", "No minimum")}
          {field("maxUses", "Number of uses", "No limit")}
        </div>
        {msg && <Notice kind={msg.ok ? "ok" : "bad"}>{msg.text}</Notice>}
        <button onClick={create} disabled={busy || !f.code.trim()} className="btn-primary flex min-h-11 w-full items-center justify-center rounded-xl text-[13px] font-bold text-black disabled:opacity-50">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : "Create coupon"}</button>
      </Card>
      {!data.ok && <Notice kind="bad">{data.error}</Notice>}
      {list.length === 0 ? <p className="py-6 text-center text-[12px] text-muted-foreground">No coupons yet</p> : list.map((c) => {
        const dead = couponProblem(c, Infinity, c.used ?? 0)
        return (
          <article key={c.id} className="flex items-center gap-3 rounded-2xl border border-border bg-card p-3.5">
            <Percent className="h-4 w-4 shrink-0 text-amber-400" />
            <div className="min-w-0 flex-1">
              <p className="text-[14px] font-black" translate="no">{c.code} <span className="text-amber-400" dir="ltr">−{c.percent}%</span></p>
              <p className="text-[11px] text-muted-foreground">{c.max_uses == null ? `Used ${c.used ?? 0}` : `Used ${c.used ?? 0} of ${c.max_uses}`}{Number(c.min_total) > 0 && <span>{` · From ${pi(c.min_total)}`}</span>}{c.expires_at && <span>{` · Until ${date(c.expires_at)}`}</span>}</p>
              {dead && <p className="text-[11px] font-semibold text-red-400">{dead}</p>}
            </div>
            <button onClick={() => navigator.clipboard?.writeText(c.code)} aria-label="Copy" className="flex h-10 w-10 items-center justify-center rounded-xl border border-border"><Copy className="h-4 w-4" /></button>
            <button onClick={() => remove(c)} aria-label="Delete" className="flex h-10 w-10 items-center justify-center rounded-xl border border-red-400/30 text-red-400"><Trash2 className="h-4 w-4" /></button>
          </article>
        )
      })}
      {data.ok && <p className="text-center text-[11px] text-muted-foreground">{`You can have ${data.limit} active coupons.`}</p>}
    </>
  )
}

function StoreSettings({ uid }: { uid: string }) {
  const { data, mutate } = useSWR(["dabia-store-settings", uid], () => storeApi<{ settings: { paused_until: string | null; pause_note: string | null; offers_on: boolean } }>("settings"))
  const [days, setDays] = useState(7)
  const [note, setNote] = useState("")
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  if (!data) return <Spin />
  if (!data.ok) return <Notice kind="bad">{data.error}</Notice>
  const s = data.settings, paused = !!s.paused_until && Date.parse(s.paused_until) > Date.now()
  const save = async (v: object, text: string) => {
    setBusy(true); setMsg(null)
    const r = await storeApi("settingsSave", v)
    setBusy(false)
    setMsg(r.ok ? { ok: true, text } : { ok: false, text: r.error })
    mutate()
  }
  return (
    <>
      {msg && <Notice kind={msg.ok ? "ok" : "bad"}>{msg.text}</Notice>}
      <Card title="Offers from buyers">
        <div className="flex items-center justify-between gap-4">
          <p className="text-[12px] leading-relaxed text-muted-foreground">Buyers can propose a price up to 40% below yours. You accept, decline or propose another price.</p>
          <button role="switch" aria-checked={s.offers_on} aria-label="Offers from buyers" disabled={busy} dir="ltr"
            onClick={() => save({ offersOn: !s.offers_on }, s.offers_on ? "Offers are off." : "Offers are on.")}
            className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${s.offers_on ? "bg-teal-500" : "bg-secondary border border-border"}`}>
            <span className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-all ${s.offers_on ? "left-6" : "left-1"}`} />
          </button>
        </div>
      </Card>
      <Card title="Take a break">
        {paused ? <>
          <p className="text-[12px] leading-relaxed text-muted-foreground">{`Your store is on a break until ${date(s.paused_until!)}. Buyers see your products but cannot buy them.`}</p>
          <button onClick={() => save({ pauseDays: 0 }, "Your store is open again.")} disabled={busy} className="btn-primary min-h-11 w-full rounded-xl text-[13px] font-bold text-black disabled:opacity-50">Open the store now</button>
        </> : <>
          <p className="text-[12px] leading-relaxed text-muted-foreground">Going away? Buyers still see your products but cannot order, so no order is refunded because you were not there to ship it. Orders already paid still have to ship on time.</p>
          <div className="grid grid-cols-4 gap-2">{[3, 7, 14, 30].map((d) => <button key={d} onClick={() => setDays(d)} aria-pressed={days === d} className={`min-h-10 rounded-xl border text-[12px] font-bold ${days === d ? "border-teal-500 bg-teal-500/10" : "border-border"}`}>{`${d} days`}</button>)}</div>
          <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={160} placeholder="Note for buyers (optional)" aria-label="Note for buyers (optional)" className="w-full rounded-xl input-field px-3 py-2.5 text-sm" />
          <button onClick={() => save({ pauseDays: days, note }, "Your store is on a break.")} disabled={busy} className="min-h-11 w-full rounded-xl border border-border text-[13px] font-bold disabled:opacity-50">Start the break</button>
        </>}
      </Card>
    </>
  )
}

export default function StorePage() {
  useTranslation()
  const { user, loading } = useUserAuth()
  const [tab, setTab] = useState<"insights" | "coupons" | "settings">("insights")
  if (loading && !user) return <PageShell title="Store tools"><Spin /></PageShell>
  if (!user) return <SignedOut icon={Store} title="Store tools" description="Your sales, coupons and store settings." points={["See sales, views and orders in one place", "Create coupons and take a break when you travel"]} />
  if (user.role === "buyer") return (
    <PageShell title="Store tools">
      <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-border px-6 py-14 text-center">
        <Store className="h-8 w-8 text-muted-foreground/40" />
        <p className="text-sm font-bold">Open your store first</p>
        <Link href="/products/add" className="btn-primary flex min-h-11 items-center rounded-xl px-5 text-[13px] font-bold text-black">Start Selling</Link>
      </div>
    </PageShell>
  )
  return (
    <PageShell title="Store tools">
      <Tabs value={tab} onChange={setTab} items={[{ key: "insights", label: "Insights" }, { key: "coupons", label: "Coupons" }, { key: "settings", label: "Settings" }]} />
      {tab === "insights" ? <Insights uid={String(user.id)} /> : tab === "coupons" ? <Coupons uid={String(user.id)} /> : <StoreSettings uid={String(user.id)} />}
    </PageShell>
  )
}
