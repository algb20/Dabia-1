-- Already applied to Dabia's database on 2026-07-30. Kept so the history matches; it will not run again.

-- منع قراءة العميل لعمودَي الرصيد والهاتف (كانا يُكشفان لكل مستخدم للعموم).
-- القراءة الخاصة بالنفس تمرّ عبر /api/dabia/wallet (service_role يتجاوز المنع).
-- لا يؤثّر على INSERT (التسجيل) ولا على SELECT للأعمدة العامة الأخرى.
REVOKE SELECT (wallet_balance, phone) ON public.users FROM anon, authenticated;
