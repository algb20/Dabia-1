"use client"
// يفتحها 5 أشخاص من التطبيق التجريبي في Pi Browser، وكلّ منهم يستلم دفعة تجريبية واحدة.
import { useEffect, useState } from "react"
import { Check, FlaskConical, Loader2 } from "lucide-react"
import { useTranslation as useDabiaTranslation } from "@/hooks/use-translation"

export default function TestnetPage() {
  useDabiaTranslation()
  const [state, setState] = useState<{ ready: boolean; wallets: number; needed: number } | null>(null)
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState("")
  const [error, setError] = useState("")

  useEffect(() => { fetch("/api/testnet-pay").then(r => r.json()).then(setState).catch(() => {}) }, [])

  const receive = async () => {
    setBusy(true); setError(""); setDone("")
    try {
      const Pi = (window as any).Pi
      if (!Pi) throw new Error("Open this page in Pi Browser.")
      const auth = await Promise.race([
        Pi.authenticate(["username", "payments"], () => {}),
        new Promise((_, no) => setTimeout(() => no(new Error("Open this page in Pi Browser.")), 60_000)),
      ]) as any
      const res = await fetch("/api/testnet-pay", { method: "POST", headers: { "X-Pi-Token": auth?.accessToken ?? "" } })
      const b = await res.json().catch(() => null)
      if (!res.ok || !b?.ok) throw new Error(b?.error || "The test network did not answer. Try again in a minute.")
      setState({ ready: true, wallets: b.wallets, needed: b.needed })
      setDone(b.already ? "Your wallet already received its test payment." : "Done. The test payment is in your wallet.")
    } catch (e) {
      setError(e instanceof Error ? e.message : "The test network did not answer. Try again in a minute.")
    } finally { setBusy(false) }
  }

  const n = Math.min(state?.wallets ?? 0, state?.needed ?? 5)
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-6 bg-background p-6 text-center">
      <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl border border-amber-400/25 bg-amber-400/10"><FlaskConical className="h-7 w-7 text-amber-400" /></div>
      <div>
        <h1 className="text-xl font-black">Receive a test payment</h1>
        <p className="mt-2 text-[14px] leading-relaxed text-muted-foreground">This helps Dabia get its Pi wallet approved. It uses test Pi with no real value, and costs you nothing.</p>
      </div>
      <div>
        <div className="flex justify-center gap-2" aria-hidden>
          {Array.from({ length: state?.needed ?? 5 }, (_, i) => (
            <span key={i} className={`flex h-9 w-9 items-center justify-center rounded-full border-2 ${i < n ? "border-emerald-400 bg-emerald-400/15 text-emerald-400" : "border-border"}`}>{i < n && <Check className="h-4 w-4" />}</span>
          ))}
        </div>
        <p className="mt-3 text-[13px] font-bold"><span>Wallets paid</span>: <bdi>{n} / {state?.needed ?? 5}</bdi></p>
      </div>
      {state && !state.ready && <p className="rounded-xl border border-border bg-card px-3 py-2.5 text-[13px]">The test wallet is not set up yet.</p>}
      {done && <p role="status" className="rounded-xl border border-emerald-400/30 bg-emerald-400/10 px-3 py-2.5 text-[13px] font-semibold text-emerald-400">{done}</p>}
      {error && <p role="alert" className="rounded-xl border border-red-400/30 bg-red-400/10 px-3 py-2.5 text-[13px] font-semibold text-red-400">{error}</p>}
      <button onClick={receive} disabled={busy || !state?.ready} className="flex w-full items-center justify-center gap-2 rounded-2xl bg-amber-400 py-3.5 text-sm font-bold text-black active:scale-[0.99] disabled:opacity-50">
        {busy && <Loader2 className="h-4 w-4 animate-spin" />}<span>Receive test Pi</span>
      </button>
    </main>
  )
}
