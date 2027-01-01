// ═══════════════════════════════════════════════════════════════════════════
// بناء ترويسات المصادقة للطلبات إلى مسارات API الحسّاسة من العميل.
//
// جلسة Supabase: ترويسة Authorization: Bearer <JWT>
// Pi users:   ترويسة X-Pi-Token: <Pi accessToken>  (يتحقّق منها الخادم عبر /me)
//
// رمز Pi لا يُحفظ في تخزين دائم (قد ينتهي)؛ يُحتفظ به في الذاكرة فقط، ويُلتقط
// عند تسجيل الدخول بـ Pi. إن غاب ووُجد Pi Browser نطلب واحداً جديداً بصمت.
// ═══════════════════════════════════════════════════════════════════════════
import { supabase } from "./db"
import { isPiClient } from "@/lib/pi-mode"

let piAccessToken: string | null = null

// خارج Pi Browser يأتي الرمز من Pi Sign-In ولا يمكن طلبه مجدّداً بصمت، فيُحفظ
// لعمر التبويب فقط (sessionStorage) مع وقت انتهائه.
const WEB_TOKEN = "dabia_pi_web_token"

export function setPiWebToken(token: string, expiresInSec: number | null): void {
  piAccessToken = token
  const exp = expiresInSec && expiresInSec > 0 ? Date.now() + expiresInSec * 1000 : null
  try { sessionStorage.setItem(WEB_TOKEN, JSON.stringify({ token, exp })) } catch {}
}

function readWebToken(): string | null {
  try {
    const v = JSON.parse(sessionStorage.getItem(WEB_TOKEN) || "null")
    if (!v?.token) return null
    if (v.exp && v.exp < Date.now()) { sessionStorage.removeItem(WEB_TOKEN); return null }
    return v.token
  } catch { return null }
}

export function clearPiToken(): void {
  piAccessToken = null
  try { sessionStorage.removeItem(WEB_TOKEN) } catch {}
}

// يُستدعى بعد Pi.authenticate الناجح لالتقاط الرمز لإعادة استخدامه.
export function setPiAccessToken(token: string | null): void {
  piAccessToken = token || null
}

export async function buildAuthHeaders(opts: { withPi?: boolean } = {}): Promise<Record<string, string>> {
  const headers: Record<string, string> = { "Content-Type": "application/json" }

  // 1) جلسة Supabase الحقيقية — الأفضل والأكثر أماناً
  try {
    const { data: { session } } = await supabase.auth.getSession()
    if (session?.access_token) {
      headers["Authorization"] = `Bearer ${session.access_token}`
      if (!opts.withPi) return headers
    }
  } catch { /* لا جلسة — نتابع لمسار Pi */ }

  if (!piAccessToken && typeof window !== "undefined") piAccessToken = readWebToken()

  // 2) مستخدم Pi — رمز من الذاكرة أو نطلبه بصمت داخل Pi Browser
  if (!piAccessToken && typeof window !== "undefined" && (window as any).Pi && isPiClient()) {
    try {
      const auth = await (window as any).Pi.authenticate(["username", "payments"], () => {})
      piAccessToken = auth?.accessToken ?? null
    } catch { /* تعذّر — تبقى الترويسة بلا مصادقة فيرفض الخادم */ }
  }
  if (piAccessToken) headers["X-Pi-Token"] = piAccessToken

  return headers
}
