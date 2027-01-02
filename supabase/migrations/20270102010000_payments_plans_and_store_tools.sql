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
--    Price, delivery address and plan are fixed here, so a payment that is cut
--    off half way can be finished later without asking the buyer anything.
create table if not exists public.payment_intents (
  pi_payment_id text primary key,
  kind          text not null check (kind in ('order', 'subscription')),
  user_id       bigint not null,
  pi_uid        text,
  amount        numeric(20, 7) not null check (amount > 0),
  status        text not null default 'open' check (status in ('open', 'fulfilled', 'cancelled', 'failed')),
  txid          text,
  product_id    bigint,
  quantity      integer check (quantity is null or quantity > 0),
  unit_price    numeric(20, 7),
  discount      numeric(20, 7) not null default 0,
  offer_id      bigint,
  coupon_id     bigint,
  details       jsonb not null default '{}'::jsonb,
  tier          text check (tier is null or tier in ('pro', 'enterprise')),
  months        integer check (months is null or months between 1 and 12),
  order_id      bigint,
  period_end    timestamptz,
  failure       text,
  created_at    timestamptz not null default now(),
  fulfilled_at  timestamptz
);
create index if not exists payment_intents_user_idx on public.payment_intents (user_id, created_at desc);
create index if not exists payment_intents_open_idx on public.payment_intents (created_at) where status = 'open';
create index if not exists payment_intents_coupon_idx on public.payment_intents (coupon_id) where coupon_id is not null;

-- 2) Offers: a buyer names a price, the seller accepts, declines or counters.
create table if not exists public.product_offers (
  id          bigint generated always as identity primary key,
  product_id  bigint not null references public.products (id) on delete cascade,
  buyer_id    bigint not null,
  seller_id   bigint not null,
  list_price  numeric(20, 7) not null,
  amount      numeric(20, 7) not null check (amount > 0),
  message     text,
  status      text not null default 'pending'
              check (status in ('pending', 'countered', 'accepted', 'declined', 'withdrawn', 'expired', 'used')),
  expires_at  timestamptz not null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  check (buyer_id <> seller_id)
);
-- One live offer per buyer and product, even when two taps race.
create unique index if not exists product_offers_live_key on public.product_offers (product_id, buyer_id)
  where status in ('pending', 'countered', 'accepted');
create index if not exists product_offers_seller_idx on public.product_offers (seller_id, created_at desc);
create index if not exists product_offers_buyer_idx on public.product_offers (buyer_id, created_at desc);

-- 3) Seller coupons.
create table if not exists public.seller_coupons (
  id          bigint generated always as identity primary key,
  seller_id   bigint not null,
  code        text not null check (code ~ '^[A-Z0-9]{3,16}$'),
  percent     integer not null check (percent between 1 and 90),
  min_total   numeric(20, 7) not null default 0 check (min_total >= 0),
  max_uses    integer check (max_uses is null or max_uses > 0),
  expires_at  timestamptz,
  active      boolean not null default true,
  created_at  timestamptz not null default now(),
  unique (seller_id, code)
);

-- 4) Store settings. Public to read: a buyer must see that a store is paused.
create table if not exists public.store_settings (
  seller_id     bigint primary key,
  paused_until  timestamptz,
  pause_note    text,
  offers_on     boolean not null default true,
  updated_at    timestamptz not null default now()
);

-- 5) Search alerts.
create table if not exists public.saved_searches (
  id          bigint generated always as identity primary key,
  user_id     bigint not null,
  query       text not null check (length(query) between 2 and 60),
  max_price   numeric(20, 7),
  notified_at timestamptz,
  created_at  timestamptz not null default now()
);
create unique index if not exists saved_searches_key on public.saved_searches (user_id, lower(query));

-- 6) Official Brand is reviewed by a person before it can be bought.
create table if not exists public.brand_applications (
  user_id      bigint primary key,
  brand_name   text not null,
  website      text not null,
  note         text,
  status       text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  review_note  text,
  reviewed_by  bigint,
  reviewed_at  timestamptz,
  created_at   timestamptz not null default now()
);

-- Server only, except the store settings which are public to read.
do $$
declare t text;
begin
  foreach t in array array['payment_intents','product_offers','seller_coupons','store_settings','saved_searches','brand_applications'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;
drop policy if exists store_settings_read on public.store_settings;
create policy store_settings_read on public.store_settings for select to anon, authenticated using (true);
grant select on public.store_settings to anon, authenticated;

-- 7) An order paid with an offer or a coupon keeps the discount it was given.
alter table public.orders add column if not exists discount numeric(20, 7) not null default 0;

-- 8) Start or renew a plan from a paid intent, once, in one step.
--    A renewal adds to the time left. Changing plan turns the value left on
--    the old one into time on the new one, so no paid day is lost.
create or replace function public.apply_subscription(p_payment text, p_prices jsonb)
returns timestamptz
language plpgsql
security definer
set search_path = public
as $$
declare
  i    public.payment_intents%rowtype;
  s    public.subscriptions%rowtype;
  base timestamptz := now();
  ends timestamptz;
begin
  select * into i from public.payment_intents where pi_payment_id = p_payment and kind = 'subscription' for update;
  if not found then raise exception 'unknown payment'; end if;
  if i.status = 'fulfilled' then return i.period_end; end if;

  perform pg_advisory_xact_lock(hashtextextended('subscription:' || i.user_id, 0));
  select * into s from public.subscriptions where user_id = i.user_id;
  if found and s.expires_at > now() then
    base := now() + (s.expires_at - now())
          * ((p_prices ->> s.tier::text)::numeric / (p_prices ->> i.tier)::numeric)::double precision;
  end if;
  ends := base + make_interval(months => i.months);

  s.tier := i.tier;   -- assigned through the column's own type, text or enum
  insert into public.subscriptions (user_id, tier, activated_at, expires_at, paid_in_pi, pi_tx_id)
  values (i.user_id, s.tier, now(), ends, i.amount, i.txid)
  on conflict (user_id) do update set tier = excluded.tier, activated_at = excluded.activated_at,
    expires_at = excluded.expires_at, paid_in_pi = excluded.paid_in_pi, pi_tx_id = excluded.pi_tx_id;

  update public.payment_intents set status = 'fulfilled', fulfilled_at = now(), period_end = ends, failure = null
   where pi_payment_id = p_payment;
  return ends;
end $$;
revoke execute on function public.apply_subscription(text, jsonb) from public, anon, authenticated;
grant execute on function public.apply_subscription(text, jsonb) to service_role;

-- 9) These functions took the acting user's id as a parameter and believed it.
--    The server now establishes who is asking, so nobody else may call them.
do $$
declare sig regprocedure;
begin
  for sig in
    select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in ('admin_list_reports', 'admin_resolve_report', 'admin_list_withdrawals', 'mark_withdrawal_paid',
                        'admin_set_user_status', 'activate_verified_business', 'apply_wallet_tx')
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', sig);
    execute format('grant execute on function %s to service_role', sig);
  end loop;
end $$;

-- 10) The owner asked for the Lenovo listing to be removed. If an order points
--    at it the row has to stay, so it is hidden instead.
do $$
begin
  if to_regclass('public.product_reviews') is not null then
    delete from public.product_reviews r using public.products p
     where r.product_id = p.id and p.id = 31 and p.seller_user_id = 15 and p.name ilike 'Lenovo%';
  end if;
  delete from public.products where id = 31 and seller_user_id = 15 and name ilike 'Lenovo%';
exception when foreign_key_violation then
  update public.products set active = false where id = 31 and name ilike 'Lenovo%';
end $$;
