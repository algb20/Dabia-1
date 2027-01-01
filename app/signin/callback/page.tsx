"use client"
import { useEffect, useRef, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { AlertCircle, Loader2 } from "lucide-react"
import { useTranslation as useDabiaTranslation } from "@/hooks/use-translation"
import { useUserAuth } from "@/hooks/use-user-auth"
import { parseCallback, takeExpectedState } from "@/lib/pi-oauth"

export default function PiSignInCallback() {
  useDabiaTranslation()
  const router = useRouter()
  const { loginWithPiToken } = useUserAuth()
  const [error, setError] = useState("")
  const handled = useRef(false)

  useEffect(() => {
    if (handled.current) return
    handled.current = true
    const result = parseCallback(window.location.hash, takeExpectedState())
    // الرمز لا يبقى في شريط العنوان ولا في سجلّ المتصفّح.
    window.history.replaceState(null, "", window.location.pathname)
    if (!result.ok) { setError(result.reason); return }
    loginWithPiToken(result.token, result.expiresIn)
      .then(() => router.replace("/"))
      .catch(e => setError(e instanceof Error ? e.message : "Pi sign-in failed"))
  }, [loginWithPiToken, router])

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-background px-6 text-center">
      {error ? (
        <>
          <AlertCircle className="h-8 w-8 text-red-400" />
          <p role="alert" className="max-w-xs text-sm font-semibold">{error}</p>
          <Link href="/login" className="btn-primary rounded-2xl px-6 py-3 text-sm font-bold text-black">Back to sign in</Link>
        </>
      ) : (
        <>
          <Loader2 className="h-8 w-8 animate-spin text-amber-400" />
          <p className="text-sm font-semibold">Signing you in with Pi…</p>
        </>
      )}
    </main>
  )
}
