// فتح متجر: كل مستخدم مسجّل بحساب Pi يستطيع البيع بعد قبول الشروط.
// الدور يكتبه الخادم وحده، لحساب المُستدعي وحده، وبعد التحقّق من رمز Pi.
import { NextRequest, NextResponse } from "next/server"
import { getAdminClient } from "@/lib/dabia/db/admin"
import { resolveUserId } from "@/lib/dabia/db/resolve-user"
import { rateLimit, callerKey, tooMany } from "@/lib/dabia/rate-limit"
import { canSell, checkStore, SELLER_RULES_VERSION } from "@/lib/dabia/seller-rules"

export async function POST(req: NextRequest) {
  const gate = rateLimit(`seller:${callerKey(req)}`, 10, 60_000)
  if (!gate.ok) return tooMany(gate.retryAfter)

  const admin = getAdminClient()
  if (!admin) return NextResponse.json({ error: "Not configured" }, { status: 503 })
  const meId = await resolveUserId(req, admin)
  if (!meId) return NextResponse.json({ error: "Please sign in with Pi again, then retry." }, { status: 401 })

  const store = checkStore(await req.json().catch(() => ({})))
  if ("error" in store) return NextResponse.json({ error: store.error }, { status: 400 })

  const cols = "id, role, status, store_name, profile, pi_uid"
  const { data: me } = await admin.from("users").select(cols).eq("id", Number(meId)).maybeSingle()
  if (!me) return NextResponse.json({ error: "Account not found" }, { status: 404 })
  if (!me.pi_uid) return NextResponse.json({ error: "Selling needs a Pi account." }, { status: 403 })
  if (canSell(me)) return NextResponse.json({ user: { role: me.role, status: me.status, store_name: me.store_name } })
  // حساب موقوف أو قيد المراجعة لا يفعّل نفسه من هنا.
  if (me.status !== "active") return NextResponse.json({ error: "This account cannot open a store right now." }, { status: 403 })

  const profile = { ...(me.profile ?? {}), seller_rules: { version: SELLER_RULES_VERSION, accepted_at: new Date().toISOString() } }
  const { data, error } = await admin.from("users")
    .update({ role: "merchant", store_name: store.storeName, profile })
    .eq("id", Number(meId)).select(cols).maybeSingle()
  // القاعدة قد تتجاهل تغيير الدور بلا خطأ؛ النجاح هو ما حُفظ لا ما طُلب.
  if (error || !canSell(data)) {
    console.error("[seller] role not saved:", error?.message ?? "role unchanged")
    return NextResponse.json({ error: "Could not open your store. Please try again later." }, { status: 502 })
  }
  return NextResponse.json({ user: { role: data!.role, status: data!.status, store_name: data!.store_name } })
}
