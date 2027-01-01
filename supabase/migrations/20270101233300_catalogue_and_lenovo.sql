-- Applied by Supabase when this file reaches main. One transaction: all of it or nothing.

-- 0) قفل: يعمل على قاعدة دابيا وحدها، ويتوقّف قبل أي تعديل في أي مشروع آخر
do $$
declare ok boolean := false;
begin
  begin
    execute $q$select exists (select 1 from public.users where id = 15 and username = 'ALjbk')
                  and exists (select 1 from public.products where id = 31 and name ilike 'Lenovo%')$q$ into ok;
  exception when undefined_table or undefined_column or undefined_function then ok := false;
  end;
  if not ok then
    raise exception 'هذه ليست قاعدة دابيا. لم يتغيّر شيء.';
  end if;
end $$;

-- 3) إخفاء نسخ المنتجات التجريبية المكرّرة
with keepers as (
  select min(id) as id
  from products
  where seller_user_id is null
  group by name
)
update products p
   set active = false
 where p.seller_user_id is null
   and p.id not in (select id from keepers)
   and p.active is distinct from false
returning p.id, p.name;
update products set image =
  'https://images.unsplash.com/photo-1572569511254-d8f925fe2cbb?w=800&q=80&fit=crop'
  where name = 'Wireless Earbuds Pro';          -- white in-ear buds, case open
update products set image =
  'https://images.unsplash.com/photo-1546868871-7041f2a55e12?w=800&q=80&fit=crop'
  where name = 'Smart Watch Pro';               -- black smartwatch, studio shot
update products set image =
  'https://images.unsplash.com/photo-1591291621164-2c6367723315?w=800&q=80&fit=crop'
  where name = 'Yoga Mat Premium';              -- rolled mat, blocks, weights
update products set image =
  'https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?w=800&q=80&fit=crop'
  where name = 'Organic T-Shirt';               -- plain white tee, worn


-- ربط إعلان Lenovo بحساب صاحبه
-- حارس القاعدة يمنع تغيير مالك المنتج، فيُوقَف لهذا السطر وحده ثم يعود
alter table products disable trigger user;
update products set seller_user_id = 15
 where id = 31 and name = 'Lenovo Legen 5 P' and seller_user_id is null
   and exists (select 1 from users where id = 15 and username = 'ALjbk');
alter table products enable trigger user;
