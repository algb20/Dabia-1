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

// ── دفعة سابقة لم تكتمل ─────────────────────────────────────────────────────
// Pi يبلّغ عنها عند كل مصادقة، ولا يقبل دفعة جديدة قبل إنهائها. الخادم يقرّر:
// ما دُفع فعلاً يُكمَل ويُسلَّم، وما لم يُدفع يُلغى.
export type Earlier = { ok: boolean; kind?: "order" | "subscription" | "none"; cancelled?: boolean; order?: any; error?: string }
const recovering = new Map<string, Promise<Earlier>>()

export function recoverPayment(paymentId: string, token: string): Promise<Earlier> {
  const running = recovering.get(paymentId)
  if (running) return running
  const job = fetch("/api/dabia/payments", {
    method: "POST", headers: { "Content-Type": "application/json", "X-Pi-Token": token },
    body: JSON.stringify({ action: "recover", paymentId }),
  }).then((r) => r.json()).catch(() => ({ ok: false, error: "Could not reach Dabia. Check your connection and try again." }))
    .then((r: Earlier) => { if (!r.ok) recovering.delete(paymentId); return r })
  recovering.set(paymentId, job)
  return job
}

/** المصادقة الوحيدة في التطبيق: تلتقط الرمز وتُنهي أي دفعة معلّقة قبل أن تعود. */
export async function authenticatePi(): Promise<{ user: { uid: string; username: string }; accessToken: string; earlier: Earlier | null }> {
  const Pi = typeof window !== "undefined" ? (window as any).Pi : undefined
  if (!Pi) throw new Error("Open Dabia inside Pi Browser to continue with Pi")
  try { Pi.init?.({ version: "2.0", sandbox: false }) } catch {}
  // قد يصل البلاغ قبل الرمز أو بعده.
  let open = "", token = "", earlier: Earlier | null = null
  const auth = await Pi.authenticate(["username", "payments"], (p: any) => {
    open = String(p?.identifier ?? "")
    if (token && open) void recoverPayment(open, token)
  })
  token = auth?.accessToken ?? ""
  if (token) piAccessToken = token
  if (token && open) earlier = await recoverPayment(open, token)
  return { user: auth?.user, accessToken: token, earlier }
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
      await authenticatePi()
    } catch { /* تعذّر — تبقى الترويسة بلا مصادقة فيرفض الخادم */ }
  }
  if (piAccessToken) headers["X-Pi-Token"] = piAccessToken

  return headers
}
