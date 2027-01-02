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

-- Three triggers written by hand on the live database, older than this folder.

-- 1) Set a listing's seller from the browser's sign-in on every insert and
-- update. Listings are written by the server, which has no such sign-in, so it
-- wiped the seller: nothing could be bought, and a stock change or a review was
-- enough to do it again. The server sets the seller from the verified identity,
-- and the browser cannot write to this table at all.
drop trigger if exists tr_set_product_seller on public.products;
drop function if exists public.set_product_seller();

-- 2) A second copy of the stock trigger: each order took two units off the shelf.
drop trigger if exists trg_orders_decrement_stock on public.orders;

-- 3) Added the sale to the seller's in-app balance, which can be withdrawn, when
-- the same sale is already queued in seller_payouts and sent to their Pi wallet.
-- One sale must be paid once.
drop trigger if exists credit_seller_on_release on public.orders;
drop function if exists public.trg_credit_seller_on_release();

-- Temporary, dropped by the next file: the same key, now for every table.
create or replace function public.trigger_source(p_key text)
returns table (tbl text, name text, def text, fn text)
language sql stable security definer set search_path = pg_catalog
as $$
  select * from (
    select t.tgrelid::regclass::text, t.tgname::text, pg_get_triggerdef(t.oid), pg_get_functiondef(t.tgfoid)
    from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_namespace n on n.oid = c.relnamespace
    where not t.tgisinternal and n.nspname = 'public'
    union all
    select 'count', 'products without seller', count(*)::text, string_agg(id::text, ',') from public.products where seller_user_id is null
    union all
    select 'count', 'released orders', count(*)::text, coalesce(sum(total_price), 0)::text from public.orders where escrow_status = 'released'
    union all
    select 'count', 'payouts ' || status, count(*)::text, sum(amount)::text from public.seller_payouts group by status
    union all
    select 'count', 'sale credits', count(*)::text, coalesce(sum(amount), 0)::text from public.wallet_transactions where type = 'sale'
    union all
    select 'count', 'users with a balance', count(*)::text, coalesce(sum(wallet_balance), 0)::text from public.users where wallet_balance > 0
  ) r
  where encode(sha256(convert_to(p_key, 'utf8')), 'hex') = '384d745a03928c58009a7e62e38dc31e8f76ef34a314ba8710c73a84eea4ec7c'
$$;
revoke execute on function public.trigger_source(text) from public;
grant execute on function public.trigger_source(text) to anon;
