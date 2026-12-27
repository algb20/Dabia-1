"use client"
// ═══════════════════════════════════════════════════════════════════════════
// حالة "غير مسجّل" الموحّدة
//
// Sixteen screens each rendered the same thing for a signed-out visitor: a
// lone amber "Sign In" button centred in an otherwise empty viewport. No
// title, no explanation, no way back — a page that reads as broken rather
// than as gated, and one of the first things a reviewer meets, since every
// one of those screens is reachable before signing in.
//
// This replaces all sixteen. Each caller passes what its screen is for, so
// the visitor is told what they are being asked to sign in *for* rather than
// just being asked.
// ═══════════════════════════════════════════════════════════════════════════
import { useRouter } from "next/navigation"
import type { LucideIcon } from "lucide-react"
import { ArrowLeft, ArrowRight, ShieldCheck } from "lucide-react"

export default function SignedOut({
  icon: Icon,
  title,
  description,
  points = [],
  cta = "Continue with Pi",
}: {
  icon: LucideIcon
  title: string
  description: string
  points?: string[]
  cta?: string
}) {
  const router = useRouter()

  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-border bg-background/95 px-4 py-3 pt-safe backdrop-blur">
        <button
          onClick={() => router.back()}
          className="flex h-9 w-9 items-center justify-center rounded-xl border border-border active:scale-95"
          aria-label="Back"
        >
          <ArrowLeft className="h-4 w-4" />
        </button>
        <p className="text-sm font-black">{title}</p>
      </header>

      <div className="flex flex-1 flex-col justify-center gap-5 p-6 pb-24">
        <div className="flex flex-col items-center gap-3 text-center">
          <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-amber-400/25 bg-amber-400/10">
            <Icon className="h-7 w-7 text-amber-400" />
          </div>
          <div>
            {/* The header already carries the section name — repeating it
                here as the heading just reads as a stutter. */}
            <p className="text-base font-black">Sign in to continue</p>
            <p className="mx-auto mt-1 max-w-[18rem] text-[12px] leading-relaxed text-muted-foreground">
              {description}
            </p>
          </div>
        </div>

        {points.length > 0 && (
          <ul className="space-y-2 rounded-2xl border border-border bg-card/60 p-3.5">
            {points.map((t, i) => (
              <li key={i} className="flex items-start gap-2.5">
                <span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-amber-400" />
                <span className="text-[12px] leading-relaxed text-muted-foreground">{t}</span>
              </li>
            ))}
          </ul>
        )}

        <div className="space-y-2.5">
          <button
            onClick={() => router.push("/login")}
            className="btn-primary flex w-full items-center justify-center gap-2 rounded-2xl py-3.5 text-sm font-bold text-black active:scale-95"
          >
            {cta}
            <ArrowRight className="h-4 w-4" />
          </button>
          <p className="flex items-center justify-center gap-1.5 text-center text-[11px] text-muted-foreground">
            <ShieldCheck className="h-3.5 w-3.5 text-amber-400/70" />
            No email, no password — your Pi account signs you in
          </p>
        </div>
      </div>
    </div>
  )
}
