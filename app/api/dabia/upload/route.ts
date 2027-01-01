// إذن رفع وسائط المنتج. الخادم يتحقّق من الهوية ويختار المسار والامتداد، ثم يرفع
// المتصفّح الملف مباشرة إلى التخزين بإذن مؤقّت لملف واحد. بائع Pi لا يملك جلسة
// Supabase، فلا يصحّ أن يعتمد رفعه على سياسات التخزين الخاصّة بالجلسات.
import { NextRequest, NextResponse } from "next/server"
import { getAdminClient } from "@/lib/dabia/db/admin"
import { resolveUserId } from "@/lib/dabia/db/resolve-user"
import { checkUpload } from "@/lib/dabia/media"
import { rateLimit, callerKey, tooMany, LIMITS } from "@/lib/dabia/rate-limit"

const BUCKET = "dabia-media"

export async function POST(req: NextRequest) {
  const gate = rateLimit(`upload:${callerKey(req)}`, LIMITS.write.limit, LIMITS.write.windowMs)
  if (!gate.ok) return tooMany(gate.retryAfter)

  const admin = getAdminClient()
  if (!admin) return NextResponse.json({ error: "Not configured" }, { status: 503 })
  const meId = await resolveUserId(req, admin)
  if (!meId) return NextResponse.json({ error: "Please sign in again, then retry the upload." }, { status: 401 })

  const body = await req.json().catch(() => ({} as any))
  const kind = body?.kind === "video" ? "video" : "image"
  const check = checkUpload(kind, String(body?.type ?? ""), Number(body?.size))
  if ("error" in check) return NextResponse.json({ error: check.error }, { status: 400 })

  const path = `${kind === "video" ? "videos" : "products"}/${meId}/${crypto.randomUUID()}.${check.ext}`
  const store = admin.storage.from(BUCKET)
  const { data, error } = await store.createSignedUploadUrl(path)
  if (error || !data) return NextResponse.json({ error: error?.message ?? "Upload failed" }, { status: 502 })
  return NextResponse.json({ path, token: data.token, url: store.getPublicUrl(path).data.publicUrl })
}
