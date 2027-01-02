// اشتراك المُستدعي وحده. التفعيل لا يمرّ من هنا: يتمّ في مسار الدفع بعد أن
// تؤكّد Pi الدفعة المحفوظة لهذه الباقة وهذا الحساب.
import { NextRequest, NextResponse } from "next/server"
import { getAdminClient } from "@/lib/dabia/db/admin"
import { resolveUserId } from "@/lib/dabia/db/resolve-user"
import { currentPlan } from "@/lib/dabia/checkout"
import { callerKey, rateLimit, tooMany, LIMITS } from "@/lib/dabia/rate-limit"

export async function POST(req: NextRequest) {
  const gate = rateLimit(`plan:${callerKey(req)}`, LIMITS.orderRead.limit, LIMITS.orderRead.windowMs)
  if (!gate.ok) return tooMany(gate.retryAfter)
  const admin = getAdminClient()
  if (!admin) return NextResponse.json({ error: "Not configured" }, { status: 503 })
  const me = await resolveUserId(req, admin)
  if (!me) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  return NextResponse.json({ subscription: await currentPlan(admin, Number(me)) })
}
