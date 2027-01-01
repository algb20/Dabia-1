-- Already applied to Dabia's database on 2026-07-30. Kept so the history matches; it will not run again.

-- ═══════════════════════════════════════════════════════════════════════════
-- إغلاق جدول orders أمام العميل نهائياً — كل الوصول عبر /api/dabia/orders
-- (service_role يتجاوز RLS). هذا يزيل ثغرة السماح للزوار المجهولين بقراءة/تعديل/
-- حذف الطلبات وتحرير أموال الضمان.
-- ═══════════════════════════════════════════════════════════════════════════

-- إسقاط كل السياسات القديمة (المفتوحة والخاصة بجلسات Supabase التي لا تخدم Pi)
DROP POLICY IF EXISTS "orders_all_public"     ON public.orders;
DROP POLICY IF EXISTS "orders_select_own"     ON public.orders;
DROP POLICY IF EXISTS "orders_insert_own"     ON public.orders;
DROP POLICY IF EXISTS "orders_update_own"     ON public.orders;
DROP POLICY IF EXISTS "orders_delete_own"     ON public.orders;
DROP POLICY IF EXISTS "orders_seller_select"  ON public.orders;
DROP POLICY IF EXISTS "orders_seller_update"  ON public.orders;

-- ضمان تفعيل RLS + رفض صريح لكل عميل علني
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "deny_all_orders" ON public.orders;
CREATE POLICY "deny_all_orders" ON public.orders
  AS RESTRICTIVE FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);
