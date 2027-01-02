// من يدير Dabia: حسابات Pi محدّدة بأرقامها، يحسمها الخادم من رمز Pi المتحقَّق منه.
// كان الشرط بريد المالك مكتوباً في كود الواجهة، فيصل إلى كل زائر، ولم يعد أحد
// يستطيع الدخول به منذ حُذف الدخول بالبريد.
import type { NextRequest } from "next/server"
import type { SupabaseClient } from "@supabase/supabase-js"
import { resolveUserId } from "@/lib/dabia/db/resolve-user"

const IDS = new Set((process.env.DABIA_ADMIN_IDS || "15").split(",").map((s) => s.trim()).filter(Boolean))

export async function adminId(req: NextRequest, admin: SupabaseClient): Promise<string | null> {
  const me = await resolveUserId(req, admin)
  return me && IDS.has(me) ? me : null
}
