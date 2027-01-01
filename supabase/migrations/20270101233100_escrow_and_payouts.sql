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

-- 2) الضمان وطابور الدفع
alter table public.orders
  add column if not exists pi_payment_id text;
create unique index if not exists orders_pi_payment_id_key
  on public.orders (pi_payment_id)
  where pi_payment_id is not null;
alter table public.orders
  add column if not exists escrow_status text default 'held';
alter table public.orders
  add column if not exists escrow_released_at timestamptz;
-- A new column fills old rows with its default, so an order nobody paid for
-- would read as held money and could later be paid out. Only orders that carry
-- a payment keep 'held'.
update public.orders o
   set escrow_status = null
 where o.escrow_status = 'held'
   and o.pi_payment_id is null
   and coalesce(to_jsonb(o) ->> 'pi_tx_id', '') = '';
do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'orders_escrow_status_check'
  ) then
    alter table public.orders
      add constraint orders_escrow_status_check
      check (escrow_status in ('held', 'released', 'refunded'));
  end if;
end $$;
create index if not exists orders_escrow_status_idx
  on public.orders (escrow_status) where escrow_status = 'held';
create table if not exists public.seller_payouts (
  id              bigint generated always as identity primary key,
  order_id        bigint not null references public.orders (id) on delete restrict,
  seller_user_id  bigint,
  amount          numeric(20, 7) not null check (amount >= 0),
  status          text not null default 'pending'
                  check (status in ('pending', 'sent', 'settled', 'failed', 'cancelled')),
  reason          text not null default 'escrow_release',
  pi_payment_id   text,
  pi_tx_id        text,
  failure_reason  text,
  attempts        integer not null default 0,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  settled_at      timestamptz
);
alter table public.seller_payouts
  add column if not exists payee_user_id bigint;
comment on column public.seller_payouts.payee_user_id is
  'Who receives this payment. Null means the seller (seller_user_id); set for a buyer refund.';
create unique index if not exists seller_payouts_order_id_key
  on public.seller_payouts (order_id);
create index if not exists seller_payouts_pending_idx
  on public.seller_payouts (created_at) where status = 'pending';
create index if not exists seller_payouts_seller_idx
  on public.seller_payouts (seller_user_id);
alter table public.seller_payouts enable row level security;
create or replace function public.orders_decrement_stock()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.products
     set stock = greatest(stock - new.quantity, 0)
   where id = new.product_id
     and stock is not null;
  return new;
end $$;
drop trigger if exists orders_decrement_stock_trg on public.orders;
create trigger orders_decrement_stock_trg
  after insert on public.orders
  for each row execute function public.orders_decrement_stock();
create or replace function public.orders_restore_stock()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.escrow_status = 'refunded' and coalesce(old.escrow_status, '') <> 'refunded' then
    update public.products
       set stock = stock + new.quantity
     where id = new.product_id
       and stock is not null;
  end if;
  return new;
end $$;
drop trigger if exists orders_restore_stock_trg on public.orders;
create trigger orders_restore_stock_trg
  after update of escrow_status on public.orders
  for each row execute function public.orders_restore_stock();
create or replace view public.seller_trust_stats as
select
  o.seller_user_id,
  count(*)                                               as total_orders,
  count(*) filter (where o.escrow_status = 'released')   as completed_orders,
  count(*) filter (where o.escrow_status = 'refunded')   as refunded_orders,
  coalesce(sum(o.total_price) filter (where o.escrow_status = 'released'), 0) as released_volume,
  case
    when count(*) filter (where o.escrow_status in ('released', 'refunded')) = 0 then null
    else round(
      100.0 * count(*) filter (where o.escrow_status = 'released')
            / count(*) filter (where o.escrow_status in ('released', 'refunded')),
      1)
  end                                                    as success_rate,
  min(o.created_at)                                      as first_sale_at,
  max(o.created_at)                                      as last_sale_at
from public.orders o
where o.seller_user_id is not null
group by o.seller_user_id;
create table if not exists public.rate_limits (
  key       text primary key,
  count     integer not null default 0,
  reset_at  timestamptz not null
);
alter table public.rate_limits enable row level security;  -- server-only
create index if not exists rate_limits_reset_at_idx on public.rate_limits (reset_at);
create or replace function public.dabia_rate_limit(
  p_key text, p_limit integer, p_window_seconds integer)
returns table (allowed boolean, retry_after integer)
language plpgsql
security definer
set search_path = public
as $$
declare
  r public.rate_limits%rowtype;
begin
  insert into public.rate_limits as rl (key, count, reset_at)
  values (p_key, 1, now() + make_interval(secs => p_window_seconds))
  on conflict (key) do update
     set count    = case when rl.reset_at <= now() then 1
                         else rl.count + 1 end,
         reset_at = case when rl.reset_at <= now()
                         then now() + make_interval(secs => p_window_seconds)
                         else rl.reset_at end
  returning * into r;
  return query
    select r.count <= p_limit,
           greatest(1, ceil(extract(epoch from (r.reset_at - now())))::integer);
end $$;
revoke all on function public.dabia_rate_limit(text, integer, integer) from public, anon, authenticated;
create or replace function public.dabia_sweep_rate_limits()
returns integer
language sql
security definer
set search_path = public
as $$
  with gone as (delete from public.rate_limits where reset_at < now() - interval '1 hour' returning 1)
  select count(*)::integer from gone;
$$;
create table if not exists public.pi_payments_in (
  pi_payment_id text primary key,
  pi_uid        text,
  amount        numeric(20, 7),
  txid          text,
  created_at    timestamptz not null default now()
);
alter table public.pi_payments_in enable row level security;
create or replace view public.orphaned_payments as
  select p.pi_payment_id, p.pi_uid, p.amount, p.created_at
  from public.pi_payments_in p
  left join public.orders o on o.pi_payment_id = p.pi_payment_id
  where o.id is null;

-- Views run with their owner's rights, so they would show every seller's income
-- and every buyer's payments to anyone holding the public key. Server only.
alter view public.seller_trust_stats set (security_invoker = true);
alter view public.orphaned_payments set (security_invoker = true);
revoke all on public.seller_trust_stats, public.orphaned_payments from public, anon, authenticated;
revoke all on public.seller_payouts, public.rate_limits, public.pi_payments_in from anon, authenticated;
revoke all on function public.dabia_sweep_rate_limits() from public, anon, authenticated;
grant select on public.seller_trust_stats, public.orphaned_payments to service_role;
grant all on public.seller_payouts, public.rate_limits, public.pi_payments_in to service_role;
grant execute on function public.dabia_sweep_rate_limits(), public.dabia_rate_limit(text, integer, integer) to service_role;
