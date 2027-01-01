-- Already applied to Dabia's database on 2026-08-06. Kept so the history matches; it will not run again.

-- صورة المنتج الحقيقية من المصدر الرسمي. اختيارية — عند غيابها تُعرض البطاقة
-- المولّدة (تدرّج + حرف) كما كانت، فلا ينكسر أي منتج قديم.
ALTER TABLE public.discover_products
  ADD COLUMN IF NOT EXISTS image text;
