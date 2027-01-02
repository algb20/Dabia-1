// اشتراك الجهاز في الإشعارات. الإرسال ليس هنا: كان متاحاً لأي شخص بلا هويّة،
// فيستطيع غريب إرسال أي نصّ وأي رابط إلى أي مستخدم. صار داخل الخادم وحده.
import { NextRequest, NextResponse } from "next/server"
import { getAdminClient } from "@/lib/dabia/db/admin"
import { resolveUserId } from "@/lib/dabia/db/resolve-user"
import { pushPublicKey } from "@/lib/dabia/push"
import { callerKey, rateLimit, tooMany, LIMITS } from "@/lib/dabia/rate-limit"

export async function GET() {
  return NextResponse.json({ publicKey: pushPublicKey() })
}

async function caller(req: NextRequest) {
  const admin = getAdminClient()
  const me = admin ? await resolveUserId(req, admin) : null
  return admin && me ? { admin, me } : null
}

export async function POST(req: NextRequest) {
  const gate = rateLimit(`push:${callerKey(req)}`, LIMITS.write.limit, LIMITS.write.windowMs)
  if (!gate.ok) return tooMany(gate.retryAfter)
  const c = await caller(req)
  if (!c) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const { endpoint, p256dh, auth } = await req.json().catch(() => ({}) as any)
  // الخادم يتصل بهذا العنوان لاحقاً، فلا يُقبل إلا عنوان https عام.
  let host = ""
  try { const u = new URL(endpoint); host = u.protocol === "https:" ? u.hostname : "" } catch {}
  if (!host.includes(".") || /^[\d.]+$|^\[|\.(local|internal)$/.test(host) || typeof p256dh !== "string" || typeof auth !== "string")
    return NextResponse.json({ error: "Missing subscription fields" }, { status: 400 })
  const { error } = await c.admin.from("push_subscriptions").upsert(
    { user_id: c.me, endpoint, p256dh, auth, updated_at: new Date().toISOString() }, { onConflict: "endpoint" })
  return NextResponse.json({ ok: !error }, { status: error ? 502 : 200 })
}

export async function DELETE(req: NextRequest) {
  const c = await caller(req)
  if (!c) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const { endpoint } = await req.json().catch(() => ({}) as any)
  if (endpoint) await c.admin.from("push_subscriptions").delete().eq("endpoint", endpoint).eq("user_id", c.me)
  return NextResponse.json({ ok: true })
}
