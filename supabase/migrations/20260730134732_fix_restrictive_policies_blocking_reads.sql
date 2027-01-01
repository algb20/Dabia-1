-- Already applied to Dabia's database on 2026-07-30. Kept so the history matches; it will not run again.

-- تصحيح: السياسات RESTRICTIVE FOR ALL USING(false) كانت تحجب القراءة العامة أيضاً.
-- الصحيح: إزالة سياسات الكتابة المفتوحة فقط؛ غياب سياسة كتابة = رفض تلقائي
-- للكتابة مع بقاء القراءة عبر سياسات SELECT العامة.

-- المنتجات: أزل الحاجب الخاطئ (القراءة العامة تعود عبر سياسات SELECT الموجودة)
DROP POLICY IF EXISTS "products_deny_client_write" ON public.products;

-- التقييمات: أزل الحاجب الخاطئ (reviews_select_public يعيد القراءة العامة)
DROP POLICY IF EXISTS "reviews_deny_client_write" ON public.product_reviews;

-- الاشتراكات: العميل لا يقرؤها إطلاقاً، لكن نستبدل الحاجب FOR ALL بحاجب لا يمسّ
-- SELECT (لا حاجة له أصلاً بعد إزالة القراءة العامة — نتركه بلا سياسات = رفض تام)
DROP POLICY IF EXISTS "subscriptions_deny_client" ON public.subscriptions;
