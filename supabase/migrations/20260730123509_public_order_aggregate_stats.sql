-- Already applied to Dabia's database on 2026-07-30. Kept so the history matches; it will not run again.

-- دالة تجميع آمنة: تُرجع عدد الطلبات وإجمالي الحجم فقط (بلا أي بيانات صف/PII)
-- تسمح بإحصاءات المنصة العامة دون فتح جدول orders المُقفل.
CREATE OR REPLACE FUNCTION public.get_platform_order_stats()
RETURNS TABLE(order_count bigint, volume numeric)
LANGUAGE sql
SECURITY DEFINER
SET search_path TO ''
AS $$
  SELECT count(*)::bigint, COALESCE(sum(total_price), 0)::numeric
  FROM public.orders;
$$;

REVOKE ALL ON FUNCTION public.get_platform_order_stats() FROM public;
GRANT EXECUTE ON FUNCTION public.get_platform_order_stats() TO anon, authenticated;
