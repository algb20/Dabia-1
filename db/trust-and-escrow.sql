-- ═══════════════════════════════════════════════════════════════════════════
-- Dabia — الثقة والضمان بين البائع والمشتري
--
-- شغّل هذا الملفّ كاملاً في Supabase → SQL Editor. آمن للتكرار (idempotent):
-- كل عبارة تتحقّق قبل أن تنشئ، فتشغيله مرّتين لا يضرّ.
--
-- ما الذي يفعله، ولماذا:
--
--  1. orders.pi_payment_id + فهرس فريد  — دفعة واحدة لطلب واحد. بدونه يمكن
--     اقتباس نفس الدفعة المكتملة في طلب بعد طلب، وكل واحد بضاعة مجّانية.
--     الفهرس هو الضمانة الفعلية عند تسابق طلبين؛ الفحص في الكود رسالة خطأ.
--
--  2. seller_payouts  — سجلّ ما يُستحقّ للبائع. تحرير الضمان يكتب صفّاً هنا
--     أولاً ثم يُحرِّر، فلا توجد لحظة يقرأ فيها الضمان "محرَّر" ولا سجلّ
--     يقول لمن يُدفع.
--
--  3. orders_decrement_stock  — خصم المخزون ذرّياً داخل معاملة الإدراج.
--     الخصم في كود التطبيق يخسر أحد طلبين متسابقين على آخر قطعة.
--
--  4. مؤشّرات ثقة محسوبة من الواقع لا من ادّعاء البائع.
--
-- ملاحظة: لم أتمكّن من قراءة قاعدتك (صلاحيات MCP مرفوضة)، لذا كُتب كل شيء
-- ليعمل سواء أكانت البنية موجودة جزئياً أم لا.
-- ═══════════════════════════════════════════════════════════════════════════

begin;

-- ─── 1. ربط الدفعة بالطلب ──────────────────────────────────────────────────

alter table public.orders
  add column if not exists pi_payment_id text;

-- Partial: historical rows have no payment id and must not collide with
-- each other. Only real payment identifiers are constrained.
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

-- Only the three states the code knows how to reason about.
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


-- ─── 2. سجلّ مستحقّات البائعين ──────────────────────────────────────────────

create table if not exists public.seller_payouts (
  id              bigint generated always as identity primary key,
  order_id        bigint not null references public.orders (id) on delete restrict,
  seller_user_id  bigint,
  amount          numeric(20, 7) not null check (amount >= 0),
  -- pending → sent → settled, or failed. The queue in
  -- app/api/dabia/payouts/route.ts only ever moves a row forward.
  status          text not null default 'pending'
                  check (status in ('pending', 'sent', 'settled', 'failed', 'cancelled')),
  reason          text not null default 'escrow_release',
  -- escrow_release | escrow_auto_release | buyer_refund | dispute_refund
  -- Pi's own identifiers for the App-to-User payment that settles this row.
  pi_payment_id   text,
  pi_tx_id        text,
  failure_reason  text,
  attempts        integer not null default 0,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  settled_at      timestamptz
);

-- المستفيد. فارغ = البائع (كل الصفوف القديمة)، وإلا المشتري في الاسترداد.
--
-- A refund used to be a status change and nothing more: the order read
-- 'refunded', the buyer was even notified, and the Pi never moved. Refunds go
-- through this same queue now, paid to the buyer, so the word in the database
-- and the money on the chain mean the same thing.
--
-- add column if not exists, so this is safe whether the table was just created
-- above or already existed from an earlier run of this script.
alter table public.seller_payouts
  add column if not exists payee_user_id bigint;

comment on column public.seller_payouts.payee_user_id is
  'Who receives this payment. Null means the seller (seller_user_id); set for a buyer refund.';

-- One payout per order. A repeated confirmReceived must not queue a second.
create unique index if not exists seller_payouts_order_id_key
  on public.seller_payouts (order_id);

create index if not exists seller_payouts_pending_idx
  on public.seller_payouts (created_at) where status = 'pending';

create index if not exists seller_payouts_seller_idx
  on public.seller_payouts (seller_user_id);

-- Deny-all by design: this table is written and read only by the server
-- through service_role, which bypasses RLS. Enabling RLS with no policy is
-- what makes "server-only" true rather than merely intended. Do not add a
-- policy here — a client that can read it learns every seller's revenue, and
-- a client that can write it can pay itself.
alter table public.seller_payouts enable row level security;


-- ─── 3. خصم المخزون ذرّياً ──────────────────────────────────────────────────

create or replace function public.orders_decrement_stock()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- A null stock means the seller does not track it, which is not the same
  -- as zero. Only tracked listings are decremented, and never below zero.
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


-- ─── 4. إعادة المخزون عند الإلغاء/الاسترداد ────────────────────────────────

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


-- ─── 5. مؤشّرات الثقة — محسوبة لا مُدّعاة ───────────────────────────────────
--
-- A trust score a seller can set is not a trust score. This view derives one
-- from what actually happened: orders that completed, money that was released
-- rather than refunded, and how long the seller took to ship.

create or replace view public.seller_trust_stats as
select
  o.seller_user_id,
  count(*)                                               as total_orders,
  count(*) filter (where o.escrow_status = 'released')   as completed_orders,
  count(*) filter (where o.escrow_status = 'refunded')   as refunded_orders,
  coalesce(sum(o.total_price) filter (where o.escrow_status = 'released'), 0) as released_volume,
  -- Share of settled orders that ended with the buyer confirming receipt.
  -- Null while the seller has no settled order yet: an unproven seller is
  -- not the same as a bad one, and showing 0% would say the opposite.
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

-- ─── 6. حدّ المعدّل المشترك ─────────────────────────────────────────────────
--
-- An in-process counter passed locally and did nothing in production: Vercel
-- spread 25 sequential calls across lambda instances and each counted from
-- zero. This is the count they all share.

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
  -- ON CONFLICT DO UPDATE takes a row lock, so concurrent callers queue
  -- rather than each reading the same count and writing it back.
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

-- Stale keys are never read again; sweep them so the table stays small.
-- (Call from the daily cron, or leave it — the table is tiny either way.)
create or replace function public.dabia_sweep_rate_limits()
returns integer
language sql
security definer
set search_path = public
as $$
  with gone as (delete from public.rate_limits where reset_at < now() - interval '1 hour' returning 1)
  select count(*)::integer from gone;
$$;

-- ═══════════════════════════════════════════════════════════════════════════
-- بعد التشغيل، تحقّق بهذا:
--
--   select column_name from information_schema.columns
--    where table_name = 'orders' and column_name in ('pi_payment_id','escrow_status');
--   -- متوقّع: صفّان
--
--   select count(*) from public.seller_payouts;   -- متوقّع: 0
--
--   select tgname from pg_trigger where tgrelid = 'public.orders'::regclass
--     and tgname like 'orders_%stock%';
--   -- متوقّع: orders_decrement_stock_trg و orders_restore_stock_trg
-- ═══════════════════════════════════════════════════════════════════════════

-- ═══════════════════════════════════════════════════════════════════════════
-- ملاحظة على تبعية pi-backend
--
-- pi-backend@0.1.3 (الوحيد المنشور) يعتمد stellar-sdk@10، الذي يجرّ toml@2
-- بستّ ثغرات عالية بلا إصلاح. لم أرقِّ السلسلة لأن pi-backend يستعمل
-- StellarSdk.Server وقد أُزيل في stellar-sdk@11+ — الترقية تكسر الدفع وقت
-- التشغيل دون أن يظهر ذلك في البناء.
--
-- الثغرات كلّها في toml.parse() على مُدخل يتحكّم به المهاجم، ويُستعمل فقط في
-- StellarTomlResolver الذي يجلب stellar.toml من نطاق خارجي. مسارنا
-- (createPayment/submitPayment/completePayment) لا يمرّ به إطلاقاً.
-- ═══════════════════════════════════════════════════════════════════════════

-- ═══════════════════════════════════════════════════════════════════════
-- سجلّ المدفوعات الواردة المكتملة
--
-- Pi takes the buyer's money at completion. The order is created by a
-- separate call right after, and that call can fail — a dropped connection,
-- a closed app, a rate limit. The buyer was then shown "quote this reference
-- to support", but nothing on the server knew the payment existed at all, so
-- there was nothing for support to look up and no way to find an orphaned
-- payment other than reconciling Pi's dashboard by hand.
--
-- One row is written the moment Pi confirms the money moved, before the order
-- is attempted. An orphan is then simply a row here whose pi_payment_id
-- appears in no order.
-- ═══════════════════════════════════════════════════════════════════════
create table if not exists public.pi_payments_in (
  pi_payment_id text primary key,
  pi_uid        text,
  amount        numeric(20, 7),
  txid          text,
  created_at    timestamptz not null default now()
);

alter table public.pi_payments_in enable row level security;
-- لا سياسات: لا يُقرأ ولا يُكتب إلا من الخادم بمفتاح الخدمة. مقصود.

-- الأيتام: دفعة مكتملة بلا طلب.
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

commit;
