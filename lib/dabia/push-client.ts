// إشعارات هذا الجهاز — في المتصفح. الإذن يُطلب حين يضغط المستخدم الزرّ فقط.
import { buildAuthHeaders } from "@/lib/dabia/auth-headers"

export type PushState = "unsupported" | "blocked" | "off" | "on"

const b64 = (buf: ArrayBuffer | null) => (buf ? btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "") : "")
const bytes = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0))
const supported = () => typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window
const registration = () => navigator.serviceWorker.register("/sw.js", { scope: "/" })

export async function pushState(): Promise<PushState> {
  if (!supported()) return "unsupported"
  if (Notification.permission === "denied") return "blocked"
  if (Notification.permission !== "granted") return "off"
  try { return (await (await registration()).pushManager.getSubscription()) ? "on" : "off" } catch { return "unsupported" }
}

/** يربط الجهاز بالحساب الحالي. ask = ضغط المستخدم الزرّ، وإلا يُجدَّد ربط موجود فقط. */
export async function connectPush(ask: boolean): Promise<PushState> {
  const now = await pushState()
  if (now === "unsupported" || now === "blocked" || (!ask && now === "off")) return now
  if (Notification.permission !== "granted" && (await Notification.requestPermission()) !== "granted") return pushState()
  const { publicKey } = await (await fetch("/api/dabia/push")).json()
  if (!publicKey) return "unsupported"
  await registration()
  const reg = await navigator.serviceWorker.ready
  let sub = await reg.pushManager.getSubscription()
  // اشتراك بمفتاح سابق لا يصل إليه شيء: يُستبدل.
  if (sub && b64(sub.options.applicationServerKey) !== publicKey) { await sub.unsubscribe(); sub = null }
  sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(publicKey) })
  const res = await fetch("/api/dabia/push", {
    method: "POST", headers: await buildAuthHeaders(),
    body: JSON.stringify({ endpoint: sub.endpoint, p256dh: b64(sub.getKey("p256dh")), auth: b64(sub.getKey("auth")) }),
  })
  if (!res.ok) { if (ask) await sub.unsubscribe(); throw new Error("not saved") }
  return "on"
}

/** عند الإيقاف أو الخروج: لا تصل إشعارات حساب إلى جهاز تركه صاحبه. */
export async function disconnectPush(): Promise<PushState> {
  if (!supported()) return "unsupported"
  const sub = await (await navigator.serviceWorker.getRegistration("/"))?.pushManager.getSubscription()
  if (sub) {
    await fetch("/api/dabia/push", { method: "DELETE", headers: await buildAuthHeaders(), body: JSON.stringify({ endpoint: sub.endpoint }) }).catch(() => {})
    await sub.unsubscribe()
  }
  return pushState()
}
