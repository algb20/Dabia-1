-- Already applied to Dabia's database on 2026-07-30. Kept so the history matches; it will not run again.

-- ثغرة تصيّد: سياسة official_links_write_all (ALL/USING(true)) تسمح لأي زائر
-- بتغيير الروابط الرسمية للتطبيق (فيسبوك/تيليجرام/…) إلى روابط خبيثة يراها كل
-- المستخدمين على أنها "رسمية". لا يوجد أي كود تطبيق يكتب لهذا الجدول (الإدارة
-- تتم من Supabase Table Editor بـ service_role الذي يتجاوز RLS). لذا نُبقي
-- القراءة العامة ونمنع الكتابة من العميل نهائياً.
DROP POLICY IF EXISTS "official_links_write_all" ON public.app_official_links;

-- تأكيد بقاء القراءة العامة (الروابط معروضة للجميع)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname='public' AND tablename='app_official_links' AND cmd='SELECT'
  ) THEN
    CREATE POLICY "official_links_select_public" ON public.app_official_links
      FOR SELECT TO anon, authenticated USING (true);
  END IF;
END $$;
