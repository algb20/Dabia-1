"use client"
// ═══════════════════════════════════════════════════════════════════════════
// الدخول والتسجيل بهوية Pi — مكوّن واحد لكلا المسارين
//
// Pi's Mainnet Listing Requirements: "Apps must integrate Pi's Authentication
// SDK for user logins. Other login methods, such as email or third-party
// accounts, are prohibited." The email/password forms and the emailed OTP
// step that /login and /register used to carry were removed outright rather
// than hidden behind a surface check, because the rule is unconditional.
//
// Both routes survive because eleven screens send a signed-out visitor to one
// or the other, and because with Pi there is no distinction left to draw:
// loginWithPi() resolves to loginOrRegisterWithPi(), which creates the
// account when the uid is new. Signing in *is* signing up. The two pages
// differ only in wording, so they share this component.
// ═══════════════════════════════════════════════════════════════════════════
import { useState, useEffect } from "react"
import { useRouter } from "next/navigation"
import Link from "next/link"
import { useUserAuth } from "@/hooks/use-user-auth"
import { usePiNetworkAuthentication } from "@/hooks/use-pi-network-authentication"
import { getUserByPiUid } from "@/lib/dabia/db"
import { isInsidePiBrowser, openInPiBrowser } from "@/lib/pi-browser"
import { startPiSignIn } from "@/lib/pi-oauth"
import { X, Loader2, AlertCircle, ArrowRight, CheckCircle2, ShieldCheck, Wallet, UserCheck } from "lucide-react"

export default function PiSignIn({ mode }: { mode: "signin" | "create" }) {
  const router = useRouter()
  const { loginWithPi } = useUserAuth()
  const { piUser } = usePiNetworkAuthentication()
  const [piLoading, setPiLoading] = useState(false)
  const [error, setError] = useState("")
  const [inPi, setInPi] = useState<boolean | null>(null)

  useEffect(() => setInPi(isInsidePiBrowser()), [])

  // Ask the database rather than guess whether this Pi identity is known.
  const [piMatch, setPiMatch] = useState<"checking" | "found" | "new" | "none">("none")
  useEffect(() => {
    if (!piUser?.uid) return
    setPiMatch("checking")
    getUserByPiUid(piUser.uid).then(u => setPiMatch(u ? "found" : "new")).catch(() => setPiMatch("none"))
  }, [piUser?.uid])

  const handlePiLogin = async () => {
    // خارج Pi Browser لا يعمل الـSDK؛ الدخول يمرّ عبر صفحة Pi نفسها ثم يعود.
    if (inPi === false) { setPiLoading(true); startPiSignIn(); return }
    setPiLoading(true); setError("")
    try {
      await loginWithPi()
      router.replace("/")
    } catch (e) {
      setError(e instanceof Error ? e.message : "Pi sign-in failed")
    } finally {
      setPiLoading(false)
    }
  }

  const creating = mode === "create"

  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-border bg-background/95 px-4 py-3 pt-safe backdrop-blur">
        <button onClick={() => router.back()} className="flex h-9 w-9 items-center justify-center rounded-xl border border-border active:scale-95" aria-label="Close">
          <X className="h-4 w-4" />
        </button>
        <div>
          <p className="text-sm font-black">{creating ? "Create your Dabia account" : "Sign in to Dabia"}</p>
          <p className="text-[11px] text-muted-foreground">One tap with your Pi identity</p>
        </div>
      </header>

      <div className="flex-1 overflow-y-auto p-4 space-y-4 pt-9">
        <div className="flex flex-col items-center gap-3 text-center">
          <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-amber-400/25 bg-amber-400/10">
            <ShieldCheck className="h-7 w-7 text-amber-400" />
          </div>
          <div>
            <p className="text-base font-black">Your Pi account is your Dabia account</p>
            <p className="mt-1 text-[12px] leading-relaxed text-muted-foreground">
              No email, no password to remember, nothing that can leak. Dabia verifies you through Pi Network and settles every order in Pi.
            </p>
          </div>
        </div>

        <ul className="space-y-2 rounded-2xl border border-border bg-card/60 p-3">
          {[
            { icon: UserCheck, text: "Verified identity — your Pi username carries over, so buyers and sellers know who they are dealing with" },
            { icon: Wallet,    text: "Pay and get paid in Pi, with the amount held until you confirm the order arrived" },
            { icon: ShieldCheck, text: "Nothing to remember and nothing to steal — there is no password on your account" },
          ].map(({ icon: Icon, text }, i) => (
            <li key={i} className="flex items-start gap-2.5">
              <Icon className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
              <span className="text-[12px] leading-relaxed text-muted-foreground">{text}</span>
            </li>
          ))}
        </ul>

        {piMatch === "found" && (
          <div className="flex items-center gap-2 rounded-xl border border-emerald-400/20 bg-emerald-400/10 px-3 py-2.5 text-[12px] text-emerald-400">
            <CheckCircle2 className="h-4 w-4 shrink-0" /><span>Welcome back, @{piUser?.username}</span>
          </div>
        )}
        {piMatch === "new" && (
          <div className="flex items-center gap-2 rounded-xl border border-amber-400/20 bg-amber-400/10 px-3 py-2.5 text-[12px] text-amber-400">
            <CheckCircle2 className="h-4 w-4 shrink-0" /><span>Hi @{piUser?.username} — continue to finish setting up</span>
          </div>
        )}
        {error && (
          <div className="flex items-center gap-2 rounded-xl border border-red-400/20 bg-red-400/10 px-3 py-2.5 text-[12px] text-red-400">
            <AlertCircle className="h-4 w-4 shrink-0" /><span>{error}</span>
          </div>
        )}

        {/* btn-primary, deliberately not Pi's own violet: the trademark
            guidance asks third-party apps not to build their design on Pi's
            brand palette, and a full-width button in it is exactly that. */}
        <button onClick={handlePiLogin} disabled={piLoading}
          className="btn-primary w-full rounded-2xl py-3.5 text-sm font-bold text-black disabled:opacity-40 flex items-center justify-center gap-2 active:scale-95">
          {piLoading
            ? <><Loader2 className="h-4 w-4 animate-spin" />Connecting to Pi…</>
            : <>{creating ? "Create account with Pi" : "Continue with Pi"}<ArrowRight className="h-4 w-4" /></>}
        </button>

        {inPi === false && (
          <div className="space-y-2 rounded-2xl border border-dashed border-border p-3">
            <p className="text-[12px] leading-relaxed text-muted-foreground">
              You can sign in here, but paying with Pi needs <span className="font-semibold text-foreground">Pi Browser</span>, where your wallet is.
            </p>
            <button onClick={() => openInPiBrowser(window.location.origin)}
              className="w-full rounded-xl border border-amber-400/30 bg-amber-400/10 py-2.5 text-[12px] font-bold text-amber-400 active:scale-95">
              Open in Pi Browser
            </button>
          </div>
        )}

        <p className="px-2 text-center text-[10px] leading-relaxed text-muted-foreground">
          By continuing you agree to our{" "}
          <Link href="/terms" className="font-semibold text-foreground underline">Terms</Link>{" and "}
          <Link href="/privacy" className="font-semibold text-foreground underline">Privacy Policy</Link>.
        </p>
      </div>
    </div>
  )
}
