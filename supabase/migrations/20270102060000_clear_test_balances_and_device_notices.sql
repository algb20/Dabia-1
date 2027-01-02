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

-- 1,000 test Pi on each of the owner's two old accounts, with no sale or
-- transaction behind them, could be requested as a withdrawal. Cleared at the
-- owner's request.
update public.users set wallet_balance = 0
 where id in (1, 2) and username = 'ALjbk' and wallet_balance = 1000;

-- Devices that asked for notifications. The table was made by hand; this makes
-- sure it has what the server writes, and that one device belongs to one account.
create table if not exists public.push_subscriptions (
  id bigint generated always as identity primary key,
  user_id bigint not null, endpoint text not null, p256dh text not null, auth text not null
);
do $$ begin
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'push_subscriptions' and column_name = 'user_id' and data_type = 'uuid') then
    alter table public.push_subscriptions alter column user_id type text using user_id::text;   -- accounts are numbers
  end if;
end $$;
alter table public.push_subscriptions add column if not exists updated_at timestamptz default now();
alter table public.push_subscriptions enable row level security;
revoke all on public.push_subscriptions from anon, authenticated;
grant select, insert, update, delete on public.push_subscriptions to service_role;
delete from public.push_subscriptions a using public.push_subscriptions b where a.endpoint = b.endpoint and a.ctid < b.ctid;
create unique index if not exists push_subscriptions_endpoint_key on public.push_subscriptions (endpoint);
