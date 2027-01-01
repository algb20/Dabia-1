-- Already applied to Dabia's database on 2026-07-30. Kept so the history matches; it will not run again.

-- إغلاق قراءة النزاعات العامة (كانت تكشف أطراف كل نزاع وأسبابه ووصفه للجميع).
-- القراءة الآن عبر /api/dabia/orders بفرض الملكية. الكتابة أصلاً عبر RPCs موثوقة.
DROP POLICY IF EXISTS "disputes_read" ON public.order_disputes;
