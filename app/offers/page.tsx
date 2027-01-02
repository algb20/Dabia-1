"use client"
import { useTranslation } from "@/hooks/use-translation"
import { useEffect, useState } from "react"
import Link from "next/link"
import useSWR from "swr"
import { Loader2, Tag } from "lucide-react"
import SignedOut from "@/components/signed-out"
import { Notice, PageShell, Tabs } from "@/components/page-shell"
import { useUserAuth } from "@/hooks/use-user-auth"
import { storeApi } from "@/lib/dabia/store-api"
import type { Offer, OfferStatus } from "@/lib/dabia/offers"

type Row = Offer & { product: { id: number; name: string; image: string | null; price: number } | null; buyer: string }
const pi = (n: number | string) => `${Number(n).toLocaleString("en-US", { maximumFractionDigits: 4 })}π`
const LABEL: Record<OfferStatus, [string, string]> = {
  pending: ["Waiting for the seller", "text-amber-400 bg-amber-400/10"], countered: ["New price from the seller", "text-blue-400 bg-blue-400/10"],
  accepted: ["Accepted", "text-emerald-400 bg-emerald-400/10"], declined: ["Declined", "text-red-400 bg-red-400/10"],
  withdrawn: ["Withdrawn", "text-muted-foreground bg-secondary"], expired: ["Expired", "text-muted-foreground bg-secondary"], used: ["Bought", "text-emerald-400 bg-emerald-400/10"],
}
function left(iso: string) {
  const h = Math.max(0, Math.round((Date.parse(iso) - Date.now()) / 36e5))
  return h >= 1 ? `${h} hours left` : "Less than an hour left"
}

export default function OffersPage() {
  useTranslation()
  const { user, loading: authLoading } = useUserAuth()
  const [tab, setTab] = useState<"sent" | "received">("sent")
  const [busy, setBusy] = useState<number | null>(null)
  const [counter, setCounter] = useState<{ id: number; amount: string } | null>(null)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const { data, isLoading, mutate } = useSWR(user?.id ? ["dabia-offers", user.id] : null, () => storeApi<{ me: number; offers: Row[] }>("offers"))
  const all = data?.ok ? data.offers : [], me = data?.ok ? data.me : 0
  const received = all.filter((o) => Number(o.seller_id) === me), sent = all.filter((o) => Number(o.buyer_id) === me)
  // يفتح على ما ينتظر ردّاً: البائع صاحب العروض الواردة يبدأ بها.
  const [opened, setOpened] = useState(false)
  useEffect(() => { if (!opened && data?.ok) { setOpened(true); if (received.some((o) => o.status === "pending") || !sent.length && received.length) setTab("received") } }, [data, opened, received, sent])

  if (!user && !authLoading) return <SignedOut icon={Tag} title="Offers" description="Prices you proposed to sellers, and offers buyers sent you." points={["Propose a price and get an answer within 48 hours", "An accepted price is held for you for 48 hours"]} />

  const answer = async (o: Row, a: "accept" | "decline" | "withdraw" | "counter", amount?: number) => {
    setBusy(o.id); setMsg(null)
    const r = await storeApi("offerAnswer", { offerId: o.id, answer: a, amount })
    setBusy(null)
    setMsg(r.ok ? { ok: true, text: "Done. The other side has been notified." } : { ok: false, text: r.error })
    if (r.ok) setCounter(null)
    mutate()
  }
  const list = tab === "sent" ? sent : received
  const btn = "min-h-10 flex-1 rounded-xl px-3 text-[12px] font-bold disabled:opacity-50"

  return (
    <PageShell title="Offers">
      <Tabs value={tab} onChange={setTab} items={[{ key: "sent", label: `Sent (${sent.length})` }, { key: "received", label: `Received (${received.length})` }]} />
      {msg && <Notice kind={msg.ok ? "ok" : "bad"}>{msg.text}</Notice>}
      {data && !data.ok && <Notice kind="bad">{data.error}</Notice>}
      {isLoading || authLoading ? <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
        : list.length === 0 ? (
          <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-border px-6 py-14 text-center">
            <Tag className="h-8 w-8 text-muted-foreground/40" />
            <p className="text-sm font-bold">No offers yet</p>
            <p className="text-[12px] text-muted-foreground">{tab === "sent" ? "Open a product and tap Make an offer to propose your price." : "When a buyer proposes a price, it appears here."}</p>
          </div>
        ) : list.map((o) => (
          <article key={o.id} className="space-y-3 rounded-2xl border border-border bg-card p-3">
            <Link href={`/p/${o.product_id}`} className="flex items-center gap-3">
              <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-secondary text-xl">
                {/^(https?:|\/)/.test(o.product?.image ?? "") ? <img src={o.product!.image!} alt="" className="h-full w-full object-cover" /> : (o.product?.image || "📦")}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] font-bold" translate="no">{o.product?.name ?? "—"}</p>
                <p className="text-[12px]"><span className="font-black text-amber-400">{pi(o.amount)}</span> <span className="text-muted-foreground line-through">{pi(o.list_price)}</span></p>
                {tab === "received" && <p className="text-[11px] text-muted-foreground" translate="no"><bdi>@{o.buyer}</bdi></p>}
              </div>
              <span className={`shrink-0 rounded-full px-2 py-1 text-[10px] font-bold ${LABEL[o.status][1]}`}>{tab === "received" && o.status === "pending" ? "Needs your answer" : tab === "received" && o.status === "countered" ? "Waiting for the buyer" : LABEL[o.status][0]}</span>
            </Link>
            {o.message && <p className="rounded-xl bg-secondary/50 px-3 py-2 text-[12px]" translate="no" dir="auto">{o.message}</p>}
            {["pending", "countered", "accepted"].includes(o.status) && <p className="text-[11px] text-muted-foreground">{left(o.expires_at)}</p>}

            {counter?.id === o.id ? (
              <div className="flex gap-2">
                <input autoFocus value={counter.amount} onChange={(e) => setCounter({ id: o.id, amount: e.target.value.replace(",", ".") })} inputMode="decimal" placeholder="Your price in Pi" aria-label="Your price in Pi" className="min-w-0 flex-1 rounded-xl input-field px-3 text-sm" />
                <button onClick={() => answer(o, "counter", Number(counter.amount))} disabled={busy === o.id || !counter.amount} className="btn-primary min-h-10 rounded-xl px-4 text-[12px] font-bold text-black disabled:opacity-50">Send</button>
                <button onClick={() => setCounter(null)} className="min-h-10 rounded-xl border border-border px-3 text-[12px] font-bold">Cancel</button>
              </div>
            ) : (
              <div className="flex gap-2">
                {((tab === "received" && o.status === "pending") || (tab === "sent" && o.status === "countered")) && <>
                  <button onClick={() => answer(o, "accept")} disabled={busy === o.id} className={`${btn} btn-primary text-black`}>Accept</button>
                  {tab === "received" && <button onClick={() => setCounter({ id: o.id, amount: "" })} disabled={busy === o.id} className={`${btn} border border-border`}>Propose a price</button>}
                  <button onClick={() => answer(o, "decline")} disabled={busy === o.id} className={`${btn} border border-red-400/30 text-red-400`}>Decline</button>
                </>}
                {tab === "sent" && o.status === "accepted" && <Link href={`/p/${o.product_id}`} className={`${btn} btn-primary flex items-center justify-center text-black`}>{`Buy for ${pi(o.amount)}`}</Link>}
                {((tab === "sent" && ["pending", "accepted"].includes(o.status)) || (tab === "received" && ["countered", "accepted"].includes(o.status))) &&
                  <button onClick={() => answer(o, "withdraw")} disabled={busy === o.id} className={`${btn} border border-border text-muted-foreground`}>Withdraw</button>}
              </div>
            )}
          </article>
        ))}
    </PageShell>
  )
}
