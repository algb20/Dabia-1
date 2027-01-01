-- Already applied to Dabia's database on 2026-07-30. Kept so the history matches; it will not run again.

-- إغلاق كتابة المنشورات والتعليقات المفتوحة (كان أي مجهول ينشر بهوية غيره أو
-- يعدّل/يحذف أي منشور/تعليق). الكتابة الآن عبر /api/dabia/social. القراءة عامة.

-- posts: أزل سياسات الكتابة المفتوحة (تبقى سياسات SELECT العامة)
DROP POLICY IF EXISTS "posts_insert_public" ON public.posts;
DROP POLICY IF EXISTS "posts_update_public" ON public.posts;
DROP POLICY IF EXISTS "posts_delete_public" ON public.posts;

-- product_comments: أزل سياسات الكتابة المفتوحة (تبقى SELECT العامة)
DROP POLICY IF EXISTS "comments_insert_public" ON public.product_comments;
DROP POLICY IF EXISTS "comments_update_public" ON public.product_comments;
DROP POLICY IF EXISTS "comments_delete_public" ON public.product_comments;
