// إشعار الجهاز — خادم فقط، ولا يُرسله إلا الخادم نفسه بعد حدث حقيقي.
import { createECDH, hkdfSync } from "node:crypto"
import webpush from "web-push"
import type { SupabaseClient } from "@supabase/supabase-js"

// المفتاحان من البيئة إن وُضعا. وإلا يُشتقّان على الخادم من مفتاحه السرّي باتجاه
// واحد (HKDF): المفتاح العام وحده يخرج إلى المتصفح، ولا يُستخرج منه الأصل.
function keys(): { publicKey: string; privateKey: string } | null {
  const pub = process.env.VAPID_PUBLIC_KEY?.trim(), priv = process.env.VAPID_PRIVATE_KEY?.trim()
  if (pub && priv) return { publicKey: pub, privateKey: priv }
  const root = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  if (!root) return null
  for (let i = 0; i < 8; i++) {
    const d = Buffer.from(hkdfSync("sha256", root, "dabia", `web-push p256 ${i}`, 32))
    try {
      const e = createECDH("prime256v1"); e.setPrivateKey(d)   // يرفض عدداً خارج مدى المنحنى
      return { publicKey: e.getPublicKey().toString("base64url"), privateKey: d.toString("base64url") }
    } catch { /* نادر جداً: جرّب التالي */ }
  }
  return null
}
const pair = keys()
let on = false
try {
  if (pair) { webpush.setVapidDetails(process.env.NEXT_PUBLIC_APP_URL?.startsWith("https://") ? process.env.NEXT_PUBLIC_APP_URL : "https://dabia-app.vercel.app", pair.publicKey, pair.privateKey); on = true }
} catch { /* مفتاح غير صالح: الإشعارات داخل التطبيق تبقى تعمل */ }

/** بلا مفتاح لا يُطلب من المستخدم إذن لإشعارات لن تصل. */
export const pushPublicKey = (): string => (on && pair ? pair.publicKey : "")

export async function pushTo(admin: SupabaseClient, userId: number, title: string, body: string, url = "/"): Promise<void> {
  if (!on) return
  const { data } = await admin.from("push_subscriptions").select("endpoint, p256dh, auth").eq("user_id", String(userId)).limit(10)
  const payload = JSON.stringify({ title, body, url })
  await Promise.allSettled((data ?? []).map(async (s) => {
    try { await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { timeout: 4000 }) }
    catch (e: any) { if (e?.statusCode === 404 || e?.statusCode === 410) await admin.from("push_subscriptions").delete().eq("endpoint", s.endpoint) }
  }))
}
