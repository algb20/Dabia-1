"use client"
// رأس الصفحات الفرعية الموحّد + رسالة النتيجة.
import type { ReactNode } from "react"
import { useRouter } from "next/navigation"
import { AlertCircle, CheckCircle2, X } from "lucide-react"

export function PageShell({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  const router = useRouter()
  // من إشعار أو رابط مباشر لا توجد صفحة سابقة نعود إليها.
  const back = () => (window.history.length > 1 ? router.back() : router.push("/"))
  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-border bg-background/95 px-4 py-3 pt-safe backdrop-blur">
        <button onClick={back} aria-label="Back" className="flex h-9 w-9 items-center justify-center rounded-xl border border-border active:scale-95"><X className="h-4 w-4" /></button>
        <h1 className="flex-1 text-sm font-black">{title}</h1>
        {action}
      </header>
      <main className="mx-auto w-full max-w-2xl flex-1 space-y-4 p-4 pb-20">{children}</main>
    </div>
  )
}

export function Notice({ kind, children }: { kind: "ok" | "bad"; children: ReactNode }) {
  const Icon = kind === "ok" ? CheckCircle2 : AlertCircle
  return (
    <p role={kind === "ok" ? "status" : "alert"} className={`flex items-start gap-2 rounded-xl border px-3 py-2.5 text-[12px] leading-relaxed ${kind === "ok" ? "border-emerald-400/25 bg-emerald-400/10 text-emerald-400" : "border-red-400/25 bg-red-400/10 text-red-400"}`}>
      <Icon className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden /><span>{children}</span>
    </p>
  )
}

export function Tabs<T extends string>({ value, onChange, items }: { value: T; onChange: (v: T) => void; items: { key: T; label: string }[] }) {
  return (
    <div className="flex gap-1.5" role="tablist">
      {items.map((i) => (
        <button key={i.key} role="tab" aria-selected={value === i.key} onClick={() => onChange(i.key)}
          className={`min-h-10 flex-1 rounded-xl px-2 text-[12px] font-bold transition-colors ${value === i.key ? "btn-primary text-black" : "border border-border bg-secondary/40 text-muted-foreground"}`}>{i.label}</button>
      ))}
    </div>
  )
}
