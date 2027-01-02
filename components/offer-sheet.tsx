"use client"
// ── «قدّم عرضاً»: سعر من المشتري، وردّ من البائع خلال 48 ساعة ────────────────
import { useState } from "react"
import useSWR from "swr"
import { Loader2, Tag, X } from "lucide-react"
import { Notice } from "@/components/page-shell"
import { useCloseOnBack } from "@/hooks/use-close-on-back"
import { supabase } from "@/lib/dabia/db"
import { storeApi } from "@/lib/dabia/store-api"
import { OFFER_MIN_RATIO, offerProblem, round4, type Offer } from "@/lib/dabia/offers"

const pi = (n: number | string) => `${Number(n).toLocaleString("en-US", { maximumFractionDigits: 4 })}π`

/** عرضي الجاري على المنتج + حالة متجره. الاستراحة تظهر للزائر أيضاً. */
export function useProductDeal(productId: number, sellerId: string | undefined, signedIn: boolean) {
  const { data: store } = useSWR(sellerId ? ["dabia-store-state", sellerId] : null, async () =>
    (await supabase.from("store_settings").select("paused_until, pause_note, offers_on").eq("seller_id", sellerId!).maybeSingle()).data as { paused_until: string | null; pause_note: string | null; offers_on: boolean } | null, { revalidateOnFocus: false })
  const { data: offer, mutate } = useSWR(sellerId && signedIn ? ["dabia-my-offer", productId] : null, async () => {
    const r = await storeApi<{ offer: Offer | null }>("offerFor", { productId })
    return r.ok ? r.offer : null
  })
  const pausedUntil = store?.paused_until && Date.parse(store.paused_until) > Date.now() ? store.paused_until : null
  return { offer: offer ?? null, offersOn: store?.offers_on !== false, pausedUntil, pauseNote: store?.pause_note ?? null, refresh: mutate }
}

export function OfferSheet({ product, price, onClose, onSent }: { product: { id: number; name: string }; price: number; onClose: () => void; onSent: () => void }) {
  useCloseOnBack(onClose)
  const [amount, setAmount] = useState("")
  const [message, setMessage] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const send = async () => {
    const bad = offerProblem(amount, price)
    if (bad) return setError(bad)
    setBusy(true); setError("")
    const r = await storeApi("offerCreate", { productId: product.id, amount: Number(amount), message })
    setBusy(false)
    if (r.ok) onSent(); else setError(r.error)
  }
  return (
    <div className="fixed inset-0 z-[65] flex items-end justify-center bg-black/60 backdrop-blur-sm" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label="Make an offer" className="w-full max-w-lg space-y-4 rounded-t-3xl border-t border-border bg-card p-4 pb-8" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <p className="text-sm font-black">Make an offer</p>
          <button onClick={onClose} aria-label="Close" className="flex h-9 w-9 items-center justify-center"><X className="h-4 w-4" /></button>
        </div>
        <div className="flex items-center justify-between gap-3 text-[12px]">
          <span className="truncate font-bold" translate="no">{product.name}</span>
          <span className="shrink-0 font-black text-amber-400">{pi(price)}</span>
        </div>
        <div className="grid grid-cols-3 gap-2">
          {[10, 15, 20].map((d) => {
            const v = round4(price * (1 - d / 100))
            return (
              <button key={d} onClick={() => { setAmount(String(v)); setError("") }} aria-pressed={Number(amount) === v}
                className={`min-h-14 rounded-xl border text-[13px] font-black ${Number(amount) === v ? "border-teal-500 bg-teal-500/10" : "border-border"}`}>
                {pi(v)}<span className="block text-[10px] font-semibold text-muted-foreground" dir="ltr">−{d}%</span>
              </button>
            )
          })}
        </div>
        <input value={amount} onChange={(e) => { setAmount(e.target.value.replace(",", ".")); setError("") }} inputMode="decimal" placeholder="Your price in Pi" aria-label="Your price in Pi" className="w-full rounded-xl input-field px-3 py-3 text-base font-bold" />
        <input value={message} onChange={(e) => setMessage(e.target.value)} maxLength={200} placeholder="Message to the seller (optional)" aria-label="Message to the seller (optional)" className="w-full rounded-xl input-field px-3 py-2.5 text-sm" />
        <p className="text-[11px] leading-relaxed text-muted-foreground">{`The lowest offer is ${pi(round4(price * OFFER_MIN_RATIO))}. You pay nothing now. If the seller accepts, the price is yours for 48 hours.`}</p>
        {error && <Notice kind="bad">{error}</Notice>}
        <button onClick={send} disabled={busy || !amount} className="btn-primary flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl text-sm font-bold text-black disabled:opacity-50">
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Tag className="h-4 w-4" />}<span>Send offer</span>
        </button>
      </div>
    </div>
  )
}
