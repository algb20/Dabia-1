-- Already applied to Dabia's database on 2026-08-06. Kept so the history matches; it will not run again.

-- عرض واحد لكل (منتج، مصدر) — يسمح للمزامنة بتحديث السعر بدل تكرار الصفوف.
-- تُحذف التكرارات القديمة إن وُجدت قبل إضافة القيد.
DELETE FROM public.discover_offers a
USING public.discover_offers b
WHERE a.ctid < b.ctid
  AND a.product_id = b.product_id
  AND a.source_id  = b.source_id;

CREATE UNIQUE INDEX IF NOT EXISTS discover_offers_product_source_uidx
  ON public.discover_offers (product_id, source_id);
