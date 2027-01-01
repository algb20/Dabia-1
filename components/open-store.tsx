"use client"
// فتح متجر لأي مستخدم مسجّل بـ Pi. كان الزرّ هنا يعيد إلى صفحة الدخول فلا يصل أحد إلى البيع.
import { useState } from "react"
import { useRouter } from "next/navigation"
import { ArrowLeft, Check, Loader2, ShieldCheck, Store } from "lucide-react"
import { buildAuthHeaders } from "@/lib/dabia/auth-headers"
import { MAX_STORE_NAME, SELLER_RULES } from "@/lib/dabia/seller-rules"

export type OpenedStore = { role: string; status: string; store_name: string }

const CONFIRM = [
  ["adult", "I am 18 or older"],
  ["kyc", "My Pi account is verified (KYC) and I have a Pi Wallet"],
  ["rules", "I accept the selling rules above"],
] as const

export default function OpenStore({ onOpened }: { onOpened: (u: OpenedStore) => void }) {
  const router = useRouter()
  const [storeName, setStoreName] = useState("")
  const [ok, setOk] = useState({ adult: false, kyc: false, rules: false })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const ready = storeName.trim().length >= 2 && ok.adult && ok.kyc && ok.rules

  const open = async () => {
    setBusy(true); setError("")
    try {
      const res = await fetch("/api/dabia/seller", { method: "POST", headers: await buildAuthHeaders(), body: JSON.stringify({ storeName, ...ok }) })
      const body = await res.json().catch(() => null)
      if (!body?.user) throw new Error(body?.error || "Could not open your store. Please try again later.")
      onOpened(body.user)
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not open your store. Please try again later.")
      setBusy(false)
    }
  }

  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-border bg-background/95 px-4 py-3 pt-safe backdrop-blur">
        <button onClick={() => router.back()} aria-label="Back" className="flex h-9 w-9 items-center justify-center rounded-xl border border-border active:scale-95">
          <ArrowLeft className="h-4 w-4 rtl:rotate-180" />
        </button>
        <p className="text-sm font-black">Open your store</p>
      </header>

      <form className="mx-auto w-full max-w-xl flex-1 space-y-4 p-4 pb-10" onSubmit={e => { e.preventDefault(); if (ready && !busy) open() }}>
        <div className="flex items-start gap-3">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-amber-400/25 bg-amber-400/10">
            <Store className="h-5 w-5 text-amber-400" />
          </div>
          <div>
            <p className="text-base font-black">Sell on Dabia and get paid in Pi</p>
            <p className="mt-0.5 text-[13px] leading-relaxed text-muted-foreground">It is free and opens right away. The buyer's payment is held until delivery is confirmed.</p>
          </div>
        </div>

        <div>
          <label htmlFor="store-name" className="mb-1.5 block text-[12px] font-semibold text-muted-foreground">Store name</label>
          <input id="store-name" value={storeName} maxLength={MAX_STORE_NAME} onChange={e => setStoreName(e.target.value)} placeholder="Example: Maya Studio"
            className="w-full rounded-xl border border-border bg-card px-3.5 py-3 text-[15px] outline-none focus:border-amber-400" />
        </div>

        <section className="rounded-2xl border border-border bg-card p-4">
          <p className="flex items-center gap-2 text-[13px] font-black"><ShieldCheck className="h-4 w-4 text-emerald-400" />Selling rules</p>
          <ul className="mt-3 space-y-2.5">
            {SELLER_RULES.map(r => (
              <li key={r} className="flex items-start gap-2.5 text-[13px] leading-relaxed">
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" /><span>{r}</span>
              </li>
            ))}
          </ul>
        </section>

        <div className="space-y-1">
          {CONFIRM.map(([k, label]) => (
            <label key={k} className="flex min-h-11 cursor-pointer items-center gap-3 text-[13px] font-semibold">
              <input type="checkbox" checked={ok[k]} onChange={e => setOk(s => ({ ...s, [k]: e.target.checked }))} className="h-5 w-5 shrink-0 accent-amber-500" />
              <span>{label}</span>
            </label>
          ))}
        </div>

        {error && <p role="alert" className="rounded-xl border border-red-400/30 bg-red-400/10 px-3 py-2.5 text-[13px] font-semibold text-red-400">{error}</p>}

        <button type="submit" disabled={!ready || busy} className="flex w-full items-center justify-center gap-2 rounded-2xl bg-amber-400 py-3.5 text-sm font-bold text-black active:scale-[0.99] disabled:opacity-50">
          {busy && <Loader2 className="h-4 w-4 animate-spin" />}<span>Open my store</span>
        </button>
      </form>
    </div>
  )
}
