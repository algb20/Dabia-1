// إشعار الجهاز — خادم فقط، ولا يُرسله إلا الخادم نفسه بعد حدث حقيقي.
import webpush from "web-push"
import type { SupabaseClient } from "@supabase/supabase-js"

const PUBLIC = process.env.VAPID_PUBLIC_KEY ?? ""
const PRIVATE = process.env.VAPID_PRIVATE_KEY ?? ""
let on = false
try {
  if (PUBLIC && PRIVATE) { webpush.setVapidDetails("mailto:support@dabiaapp.com", PUBLIC, PRIVATE); on = true }
} catch { /* مفتاح غير صالح: الإشعارات داخل التطبيق تبقى تعمل */ }

/** بلا المفتاح الخاص لا يُطلب من المستخدم إذن لإشعارات لن تصل. */
export const pushPublicKey = (): string => (on ? PUBLIC : "")

export async function pushTo(admin: SupabaseClient, userId: number, title: string, body: string, url = "/"): Promise<void> {
  if (!on) return
  const { data } = await admin.from("push_subscriptions").select("endpoint, p256dh, auth").eq("user_id", String(userId)).limit(10)
  const payload = JSON.stringify({ title, body, url })
  await Promise.allSettled((data ?? []).map(async (s) => {
    try { await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { timeout: 4000 }) }
    catch (e: any) { if (e?.statusCode === 404 || e?.statusCode === 410) await admin.from("push_subscriptions").delete().eq("endpoint", s.endpoint) }
  }))
}
