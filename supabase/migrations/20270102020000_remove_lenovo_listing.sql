-- Applied by Supabase when this file reaches main. One transaction: all of it or nothing.

-- Dabia's database only.
do $$
declare ok boolean := false;
begin
  begin
    execute $q$select exists (select 1 from public.users where id = 15 and username = 'ALjbk')
                  and to_regclass('public.seller_payouts') is not null$q$ into ok;
  exception when undefined_table or undefined_column or undefined_function then ok := false;
  end;
  if not ok then raise exception 'هذه ليست قاعدة دابيا. لم يتغيّر شيء.'; end if;
end $$;

-- 1) What each Pi payment is for, written before Pi is told to take the money.

-- The previous file removed the review first. That fired an older trigger which
-- cleared the seller on the listing, so the delete that looked for the seller
-- found nothing. Matched by id and name here.
do $$
begin
  delete from public.products where id = 31 and name ilike 'Lenovo%';
exception when foreign_key_violation then
  update public.products set active = false where id = 31 and name ilike 'Lenovo%';
end $$;

-- Temporary, dropped by the next file: that trigger was written by hand on the
-- live database and its source is not in this folder. Readable only with a key.
create or replace function public.trigger_source(p_key text)
returns table (tbl text, name text, def text, fn text)
language sql stable security definer set search_path = pg_catalog
as $$
  select t.tgrelid::regclass::text, t.tgname::text, pg_get_triggerdef(t.oid), pg_get_functiondef(t.tgfoid)
  from pg_trigger t
  where not t.tgisinternal
    and t.tgrelid in ('public.products'::regclass, 'public.orders'::regclass, 'public.product_reviews'::regclass, 'public.users'::regclass)
    and encode(sha256(convert_to(p_key, 'utf8')), 'hex') = '384d745a03928c58009a7e62e38dc31e8f76ef34a314ba8710c73a84eea4ec7c'
$$;
revoke execute on function public.trigger_source(text) from public;
grant execute on function public.trigger_source(text) to anon;
