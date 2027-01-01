// ═══════════════════════════════════════════════════════════════════════════
// resolveUserId — هوية المُستدعي الحقيقية لمسارات API الحسّاسة (خادم فقط).
//
// يعيد users.id (كسلسلة) بعد تحقّق فعلي من الهوية، أو null إن كان مجهولاً:
//   • مستخدمو البريد: Supabase JWT → auth.uid() → users.auth_id
//   • مستخدمو Pi:     رمز Pi → GET /me (تحقّق حقيقي من Pi) → uid → users.pi_uid
//
// يُستخدم من معالِجات المسارات فقط (تعمل بـ service_role)، ولا يُستورَد في المتصفح.
// ═══════════════════════════════════════════════════════════════════════════
import type { NextRequest } from "next/server"
import type { SupabaseClient } from "@supabase/supabase-js"
import { piMeFromToken } from "@/lib/dabia/pi-platform"
import { pickAccount, linkedAccountIds } from "@/lib/dabia/identity"

export async function resolveUserId(
  req: NextRequest,
  admin: SupabaseClient,
): Promise<string | null> {
  const authHeader = req.headers.get("Authorization") ?? ""
  const supabaseToken = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : ""
  const piToken = req.headers.get("X-Pi-Token") ?? ""

  if (supabaseToken) {
    const { data: { user }, error } = await admin.auth.getUser(supabaseToken)
    if (!error && user) {
      const { data } = await admin.from("users").select("id").eq("auth_id", user.id).maybeSingle()
      if (data?.id != null) return String(data.id)
    }
  }

  if (piToken) {
    const me = await piMeFromToken(piToken)
    if (me) {
      const { data } = await admin.from("users").select("id").eq("pi_uid", me.uid)
      const account = pickAccount(data)
      if (account) return String(account.id)
    }
  }

  return null
}

/**
 * كل حسابات المُستدعي: حسابه الحالي + أيّ صفّ آخر يُثبت رمز Pi أنّه له.
 * للملكية على المحتوى (منشور، تعليق) فقط — لا للمال: الطلبات والمحفظة
 * تبقى على حساب واحد بعينه.
 */
export async function resolveOwnedIds(
  req: NextRequest,
  admin: SupabaseClient,
  meId: string,
): Promise<Set<string>> {
  const ids = new Set<string>([meId])
  const me = await piMeFromToken(req.headers.get("X-Pi-Token") ?? "")
  if (!me) return ids

  const byUid = await admin.from("users").select("id, pi_uid, username").eq("pi_uid", me.uid)
  const byName = me.username
    ? await admin.from("users").select("id, pi_uid, username").eq("username", me.username)
    : { data: [] as any[] }
  for (const id of linkedAccountIds([...(byUid.data ?? []), ...(byName.data ?? [])], me.uid, me.username)) ids.add(id)
  return ids
}
