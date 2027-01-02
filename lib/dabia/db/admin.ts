// ═══════════════════════════════════════════════════════════════════════════
// عميل Supabase للخادم فقط (Service Role) — يتجاوز RLS ليؤدّي عمليات حسّاسة
// موثوقة من جهة الخادم (تفعيل الاشتراكات، ...).
//
// ⚠️ هذا الملف يجب ألّا يُستورَد أبداً من أي مكوّن يعمل في المتصفح. يُستورَد
// حصراً من معالِجات مسارات API (app/api/**/route.ts) التي تعمل على الخادم فقط،
// حتى لا يتسرّب المفتاح السرّي إلى حزمة العميل.
//
// المفتاح السرّي يُقرأ من متغيّر البيئة SUPABASE_SERVICE_ROLE_KEY فقط، ولا
// يُكتب داخل الكود إطلاقاً. عنوان المشروع ليس سرّاً فيُقبل له قيمة افتراضية.
// ═══════════════════════════════════════════════════════════════════════════
import { createClient, type SupabaseClient } from "@supabase/supabase-js"

// حارس دفاعي: هذا العميل يحمل صلاحيات Service Role ويجب ألّا يعمل في المتصفح
// إطلاقاً. في Next.js لا تُحزَّم معالِجات مسارات API إلى العميل، لكن هذا الحارس
// يمنع أي تسريب مستقبلي عرضي إن استُورد الملف بالخطأ في سياق متصفّح.
if (typeof window !== "undefined") {
  throw new Error("admin.ts (Supabase service-role client) must never run in the browser")
}

// Values are trimmed: a key pasted into a dashboard field easily carries a
// trailing newline, and one stray character makes Supabase answer
// "Invalid API key" — an error that points at the key rather than the paste.
const SUPABASE_URL = (
  process.env.SUPABASE_URL ||
  process.env.NEXT_PUBLIC_SUPABASE_URL ||
  "https://fjeyhpasqhhqebqmhcmy.supabase.co"
).trim()

const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()

/** Masked view of the service-role credentials, for diagnosing auth failures
 *  without ever printing the key. A service-role JWT is ~200+ characters and
 *  has three dot-separated segments; anything else is the wrong value. */
export function serviceKeyFingerprint() {
  const raw = process.env.SUPABASE_SERVICE_ROLE_KEY ?? ""
  const k = SERVICE_ROLE_KEY ?? ""
  return {
    url: SUPABASE_URL,
    key_present: Boolean(k),
    key_length: k.length,
    key_raw_length: raw.length,
    key_had_whitespace: raw.length !== k.length,
    key_masked: k.length > 8 ? `${k.slice(0, 4)}…${k.slice(-4)}` : "(too short)",
    // A JWT has exactly three segments; the publishable key is not one.
    jwt_segments: k ? k.split(".").length : 0,
    looks_like_jwt: k.startsWith("eyJ") && k.split(".").length === 3,
  }
}

let cached: SupabaseClient | null = null

// يعيد عميل الخادم إن كان المفتاح السرّي مضبوطاً، وإلا null ليتعامل المستدعي
// مع غياب الإعداد برسالة خطأ واضحة بدل فشل صامت.
export function getAdminClient(): SupabaseClient | null {
  if (!SERVICE_ROLE_KEY) return null
  if (cached) return cached
  cached = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  return cached
}

// منح/نزع شارة نوع الحساب — سلطة الخادم وحده (يتجاوز حارس العميل عبر service_role).
// تُستدعى بعد التحقّق الحقيقي من دفعة Pi، فتصبح الشارة فعلية على المستوى التقني
// لا مجرّد واجهة: enterprise → official، pro → premium، وعند الانتهاء → standard.
export async function setUserAccountTypeAdmin(
  admin: SupabaseClient,
  userId: string,
  type: "standard" | "premium" | "official",
): Promise<boolean> {
  const { error } = await admin
    .from("users")
    .update({ account_type: type })
    .eq("id", userId)
  return !error
}

export const TIER_TO_ACCOUNT_TYPE: Record<string, "premium" | "official"> = {
  pro: "premium",
  enterprise: "official",
}
