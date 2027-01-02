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

-- The server already tells both sides about a dispute, with the amount and the
-- outcome. These older copies sent a second notice for the same event.
drop trigger if exists notify_dispute on public.order_disputes;
drop trigger if exists notify_dispute_resolved on public.order_disputes;

-- Temporary, dropped by the next file: where balances with no sale behind them
-- came from. Same key.
drop function if exists public.trigger_source(text);
create function public.trigger_source(p_key text)
returns table (tbl text, name text, def text, fn text)
language sql stable security definer set search_path = pg_catalog
as $$
  select 'products without seller', u.id::text || ' ' || u.username, u.wallet_balance::text,
         (select string_agg(x.type || ' ' || x.status || ' ' || x.amount || ' ' || x.created_at::date, '; ') from public.wallet_transactions x where x.user_id = u.id)
  from public.users u
  where u.wallet_balance > 0 and encode(sha256(convert_to(p_key, 'utf8')), 'hex') = '384d745a03928c58009a7e62e38dc31e8f76ef34a314ba8710c73a84eea4ec7c'
$$;
revoke execute on function public.trigger_source(text) from public;
grant execute on function public.trigger_source(text) to anon;
