-- Already applied to Dabia's database on 2026-07-30. Kept so the history matches; it will not run again.

-- ═══════════════════════════════════════════════════════════════════════
-- إغلاق ثغرات الكتابة المفتوحة على المنتجات والتقييمات + قراءة الاشتراكات.
-- الكتابة تمرّ الآن عبر /api/dabia/products (مصادقة + ملكية بـ service_role).
-- القراءة العامة للمتجر والتقييمات تبقى كما هي (سوق مكشوف للجميع).
-- ═══════════════════════════════════════════════════════════════════════

-- 1) المنتجات: إزالة سياسة الكتابة المفتوحة (كان أي مجهول يعدّل/يحذف أي منتج)
DROP POLICY IF EXISTS "products_write_public" ON public.products;
-- منع كتابة العميل صراحةً (القراءة تبقى عبر سياسات SELECT العامة الموجودة)
DROP POLICY IF EXISTS "products_deny_client_write" ON public.products;
CREATE POLICY "products_deny_client_write" ON public.products
  AS RESTRICTIVE FOR ALL TO anon, authenticated
  USING (false) WITH CHECK (false);

-- 2) التقييمات: إزالة الكتابة المفتوحة (كان أي مجهول ينشر/يعدّل تقييمات مزيّفة)
DROP POLICY IF EXISTS "reviews_insert_public" ON public.product_reviews;
DROP POLICY IF EXISTS "reviews_update_public" ON public.product_reviews;
DROP POLICY IF EXISTS "reviews_deny_client_write" ON public.product_reviews;
CREATE POLICY "reviews_deny_client_write" ON public.product_reviews
  AS RESTRICTIVE FOR ALL TO anon, authenticated
  USING (false) WITH CHECK (false);

-- 3) الاشتراكات: إزالة القراءة العامة (كان أي مجهول يرى من دفع وكم و pi_tx_id)
-- العميل لا يقرأ subscriptions مباشرة إطلاقاً — كل شيء عبر service_role.
DROP POLICY IF EXISTS "subscriptions_select_public" ON public.subscriptions;
DROP POLICY IF EXISTS "subscriptions_deny_client" ON public.subscriptions;
CREATE POLICY "subscriptions_deny_client" ON public.subscriptions
  AS RESTRICTIVE FOR ALL TO anon, authenticated
  USING (false) WITH CHECK (false);
