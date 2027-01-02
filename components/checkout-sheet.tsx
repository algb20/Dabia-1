"use client"
// ── إتمام الطلب: الكمية والعنوان والكوبون، بالسعر الذي يحسبه الخادم ──────────
import { useEffect, useRef, useState } from "react"
import { Loader2, Minus, Plus, ShieldCheck, ShoppingCart, Tag, Truck, X } from "lucide-react"
import { Notice } from "@/components/page-shell"
import { useCloseOnBack } from "@/hooks/use-close-on-back"
import { payWithPi, quoteOrder } from "@/lib/pi-pay"
import { round4 } from "@/lib/dabia/offers"
import type { OrderQuote } from "@/lib/dabia/checkout"
import type { DBOrder, DBUser } from "@/lib/dabia/db"

const pi = (n: number) => `${n.toLocaleString("en-US", { maximumFractionDigits: 4 })}π`
const KEY = "dabia_ship"
const FIELDS = ["recipient_name", "recipient_phone", "ship_country", "ship_city", "ship_address", "ship_postal"] as const
type Ship = Record<(typeof FIELDS)[number], string>

export function CheckoutSheet({ product, unitPrice, offer, user, onClose, onPlaced }: {
  product: { id: number; name: string; image: string; stock?: number | null }
  unitPrice: number; offer?: { id: number; amount: number } | null; user: DBUser
  onClose: () => void; onPlaced: (o: DBOrder) => void
}) {
  useCloseOnBack(onClose)
  const price = offer ? Math.min(Number(offer.amount), unitPrice) : unitPrice
  const max = offer ? 1 : Math.min(product.stock ?? 999, 999)
  const [qty, setQty] = useState(1)
  const [ship, setShip] = useState<Ship>({ recipient_name: user.username || "", recipient_phone: "", ship_country: user.country || "", ship_city: "", ship_address: "", ship_postal: "" })
  const [remember, setRemember] = useState(false)
  const [touched, setTouched] = useState(false)
  const [code, setCode] = useState("")
  const [coupon, setCoupon] = useState("")
  const [couponErr, setCouponErr] = useState("")
  const [checking, setChecking] = useState(false)
  const [quote, setQuote] = useState<OrderQuote | null>(null)
  const [paying, setPaying] = useState(false)
  const [error, setError] = useState("")
  useEffect(() => {
    try { const s = JSON.parse(localStorage.getItem(KEY) || "null"); if (s) { setShip((v) => ({ ...v, ...s })); setRemember(true) } } catch {}
  }, [])

  // سعر الخادم للكمية والكوبون الحاليين. الأحدث وحده يُعتمد.
  const seq = useRef(0)
  const reprice = async (q: number, c: string) => {
    const mine = ++seq.current
    const r = await quoteOrder({ productId: product.id, quantity: q, offerId: offer?.id, coupon: c })
    if (mine !== seq.current) return null
    if (r.ok) { setQuote(r); setError("") }
    return r
  }
  useEffect(() => {
    setQuote(null)
    const t = setTimeout(async () => { const r = await reprice(qty, coupon); if (r && !r.ok) setError(r.error) }, 200)
    return () => { clearTimeout(t); seq.current++ }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qty, coupon])

  const applyCoupon = async () => {
    const c = code.trim().toUpperCase()
    if (!c) return
    setChecking(true); setCouponErr("")
    const r = await quoteOrder({ productId: product.id, quantity: qty, coupon: c })
    setChecking(false)
    if (r.ok) setCoupon(c); else setCouponErr(r.error)
  }

  const subtotal = quote?.subtotal ?? round4(price * qty), discount = quote?.discount ?? 0, total = quote?.total ?? subtotal
  const valid = FIELDS.every((k) => k === "ship_postal" || ship[k].trim())
  const submit = async () => {
    setTouched(true)
    if (!valid) return
    setPaying(true); setError("")
    try { if (remember) localStorage.setItem(KEY, JSON.stringify(ship)); else localStorage.removeItem(KEY) } catch {}
    const r = await payWithPi({ order: { productId: product.id, quantity: qty, offerId: offer?.id, coupon: coupon || undefined, shipping: ship } }, { memo: `Dabia: ${product.name}`, expected: total })
    setPaying(false)
    if (r.ok && r.order) return onPlaced(r.order)
    if (!r.ok) { setError(r.error); void quoteOrder({ productId: product.id, quantity: qty, offerId: offer?.id, coupon }).then((q) => q.ok && setQuote(q)) }
  }
  const input = (k: (typeof FIELDS)[number], label: string, cls = "", extra: object = {}) => (
    <input value={ship[k]} onChange={(e) => setShip((v) => ({ ...v, [k]: e.target.value }))} placeholder={label} aria-label={label}
      aria-invalid={touched && k !== "ship_postal" && !ship[k].trim()} maxLength={200} className={`min-w-0 rounded-xl input-field px-3 py-2.5 text-sm ${touched && k !== "ship_postal" && !ship[k].trim() ? "!border-red-400" : ""} ${cls}`} {...extra} />
  )

  return (
    <div className="fixed inset-0 z-[65] flex items-end justify-center bg-black/60 backdrop-blur-sm" onClick={() => !paying && onClose()}>
      <div role="dialog" aria-modal="true" aria-label="Checkout" className="max-h-[92vh] w-full max-w-lg space-y-4 overflow-y-auto rounded-t-3xl border-t border-border bg-card p-4 pb-8" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <p className="text-sm font-black">Checkout</p>
          <button onClick={onClose} disabled={paying} aria-label="Close" className="flex h-9 w-9 items-center justify-center disabled:opacity-40"><X className="h-4 w-4" /></button>
        </div>

        <div className="flex items-center gap-3 rounded-2xl border border-border bg-secondary/30 p-3">
          <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-secondary text-2xl">
            {/^(https?:|\/|data:)/.test(product.image) ? <img src={product.image} alt="" className="h-full w-full object-cover" /> : product.image}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13px] font-bold" translate="no">{product.name}</p>
            <p className="text-[12px] font-black text-amber-400">{pi(price)}</p>
            {offer ? <p className="text-[10px] text-muted-foreground">Your accepted offer</p>
              : product.stock != null && <p className="text-[10px] text-muted-foreground">{`${product.stock} in stock`}</p>}
          </div>
          {!offer && (
            <div className="flex items-center gap-2">
              <button onClick={() => setQty((q) => Math.max(1, q - 1))} disabled={qty <= 1 || paying} aria-label="Fewer" className="flex h-9 w-9 items-center justify-center rounded-lg border border-border disabled:opacity-40"><Minus className="h-4 w-4" /></button>
              <span className="w-7 text-center text-sm font-black" aria-live="polite">{qty}</span>
              <button onClick={() => setQty((q) => Math.min(max, q + 1))} disabled={qty >= max || paying} aria-label="More" className="flex h-9 w-9 items-center justify-center rounded-lg border border-border disabled:opacity-40"><Plus className="h-4 w-4" /></button>
            </div>
          )}
        </div>

        <div className="space-y-2">
          <p className="flex items-center gap-1.5 text-[12px] font-bold"><Truck className="h-3.5 w-3.5 text-amber-400" />Shipping details</p>
          <div className="grid grid-cols-2 gap-2">
            {input("recipient_name", "Full name *", "col-span-2", { autoComplete: "name" })}
            {input("recipient_phone", "Phone *", "col-span-2", { inputMode: "tel", autoComplete: "tel" })}
            {input("ship_country", "Country *", "", { autoComplete: "country-name" })}
            {input("ship_city", "City *", "", { autoComplete: "address-level2" })}
            {input("ship_address", "Street address *", "col-span-2", { autoComplete: "street-address" })}
            {input("ship_postal", "Postal code (optional)", "col-span-2", { autoComplete: "postal-code" })}
          </div>
          {touched && !valid && <p className="text-[11px] text-red-400" role="alert">Please fill all required (*) fields</p>}
          <label className="flex min-h-9 items-center gap-2 text-[12px] text-muted-foreground">
            <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} className="h-4 w-4 accent-teal-600" />
            <span>Remember this address on this device</span>
          </label>
        </div>

        {!offer && (
          <div className="space-y-1.5">
            <p className="flex items-center gap-1.5 text-[12px] font-bold"><Tag className="h-3.5 w-3.5 text-amber-400" />Coupon</p>
            {coupon ? (
              <div className="flex items-center justify-between rounded-xl border border-emerald-400/25 bg-emerald-400/10 px-3 py-2">
                <span className="text-[12px] font-black text-emerald-400" translate="no">{coupon}</span>
                <button onClick={() => { setCoupon(""); setCode("") }} disabled={paying} className="min-h-8 text-[12px] font-bold text-muted-foreground">Remove</button>
              </div>
            ) : (
              <div className="flex gap-2">
                <input value={code} onChange={(e) => { setCode(e.target.value); setCouponErr("") }} onKeyDown={(e) => e.key === "Enter" && applyCoupon()} placeholder="Coupon code" aria-label="Coupon code" maxLength={16} autoCapitalize="characters" className="min-w-0 flex-1 rounded-xl input-field px-3 py-2.5 text-sm uppercase placeholder:normal-case" />
                <button onClick={applyCoupon} disabled={checking || !code.trim()} className="rounded-xl border border-border px-4 text-[12px] font-bold disabled:opacity-40">{checking ? <Loader2 className="h-4 w-4 animate-spin" /> : "Apply"}</button>
              </div>
            )}
            {couponErr && <p className="text-[11px] text-red-400" role="alert">{couponErr}</p>}
          </div>
        )}

        <div className="space-y-1 rounded-2xl border border-border bg-secondary/20 p-3 text-[12px]">
          <div className="flex justify-between text-muted-foreground"><span dir="ltr">{pi(price)} × {qty}</span><span>{pi(subtotal)}</span></div>
          {discount > 0 && <div className="flex justify-between font-bold text-emerald-400"><span>Coupon discount</span><span dir="ltr">−{pi(discount)}</span></div>}
          <div className="flex justify-between text-muted-foreground"><span>Shipping</span><span>Arranged with seller</span></div>
          <div className="flex justify-between border-t border-border pt-1 text-sm font-black"><span>Total</span><span className="text-amber-400">{pi(total)}</span></div>
        </div>

        <div className="flex items-start gap-2 rounded-xl border border-emerald-400/20 bg-emerald-400/5 p-2.5">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
          <p className="text-[11px] leading-relaxed text-muted-foreground">Your payment is held by Dabia. The seller is paid after you confirm the item arrived, or 7 days after delivery if you do not open a dispute.</p>
        </div>

        {error && <Notice kind="bad">{error}</Notice>}
        <button onClick={submit} disabled={paying} className="btn-primary flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl text-sm font-bold text-black disabled:opacity-50">
          {paying ? <><Loader2 className="h-4 w-4 animate-spin" /><span>Processing…</span></> : <><ShoppingCart className="h-4 w-4" /><span>{`Place Order · Pay ${pi(total)}`}</span></>}
        </button>
      </div>
    </div>
  )
}
