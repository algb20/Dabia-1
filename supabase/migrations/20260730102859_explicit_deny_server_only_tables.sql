-- Already applied to Dabia's database on 2026-07-30. Kept so the history matches; it will not run again.

-- سياسات رفض صريحة للجداول المخصصة للخادم فقط
-- هذا لا يغيّر السلوك (RLS بدون سياسات = رفض ضمني)
-- لكنه يُسكت مستشار الأمان ويوضّح النية

-- page_views: تُكتب وتُقرأ عبر service_role فقط من API
ALTER TABLE public.page_views ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "deny_all_page_views" ON public.page_views;
CREATE POLICY "deny_all_page_views" ON public.page_views
  AS RESTRICTIVE FOR ALL TO anon, authenticated USING (false);

-- push_subscriptions: تُدار عبر /api/dabia/push بـ service_role
ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "deny_all_push_subscriptions" ON public.push_subscriptions;
CREATE POLICY "deny_all_push_subscriptions" ON public.push_subscriptions
  AS RESTRICTIVE FOR ALL TO anon, authenticated USING (false);

-- user_secrets: خزنة أسرار — رفض مطلق مقصود
ALTER TABLE public.user_secrets ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "deny_all_user_secrets" ON public.user_secrets;
CREATE POLICY "deny_all_user_secrets" ON public.user_secrets
  AS RESTRICTIVE FOR ALL TO anon, authenticated USING (false);

-- discover_conversions: server-only tracking — رفض مقصود
ALTER TABLE public.discover_conversions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "deny_all_discover_conversions" ON public.discover_conversions;
CREATE POLICY "deny_all_discover_conversions" ON public.discover_conversions
  AS RESTRICTIVE FOR ALL TO anon, authenticated USING (false);

-- Dabia: جدول قديم غير مستخدم — رفض مطلق
ALTER TABLE public."Dabia" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "deny_all_Dabia" ON public."Dabia";
CREATE POLICY "deny_all_Dabia" ON public."Dabia"
  AS RESTRICTIVE FOR ALL TO anon, authenticated USING (false);
