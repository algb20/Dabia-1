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

-- 4) جداول المزادات والشراء الجماعي
create table if not exists public.auctions (
  id              uuid primary key default gen_random_uuid(),
  seller_user_id  text        not null,
  seller_name     text        not null,
  product_name    text        not null,
  description     text,
  image           text,
  starting_price  numeric(14,4) not null check (starting_price >= 0),
  current_bid     numeric(14,4) not null default 0 check (current_bid >= 0),
  min_increment   numeric(14,4) not null default 1 check (min_increment > 0),
  reserve_price   numeric(14,4),
  status          text        not null default 'scheduled'
                    check (status in ('scheduled','live','ended','cancelled')),
  starts_at       timestamptz,
  ends_at         timestamptz not null,
  winner_user_id  text,
  created_at      timestamptz not null default now()
);
create index if not exists auctions_live_idx
  on public.auctions (status, ends_at);
create table if not exists public.auction_bids (
  id          uuid primary key default gen_random_uuid(),
  auction_id  uuid not null references public.auctions(id) on delete cascade,
  bidder_id   text not null,
  bidder_name text not null,
  amount      numeric(14,4) not null check (amount > 0),
  created_at  timestamptz not null default now()
);
create index if not exists auction_bids_auction_idx
  on public.auction_bids (auction_id, amount desc);
create table if not exists public.group_deals (
  id              uuid primary key default gen_random_uuid(),
  seller_user_id  text        not null,
  product_name    text        not null,
  image           text,
  original_price  numeric(14,4) not null check (original_price >= 0),
  group_price     numeric(14,4) not null check (group_price >= 0),
  members_needed  integer     not null check (members_needed > 1),
  members_joined  integer     not null default 1 check (members_joined >= 0),
  status          text        not null default 'open'
                    check (status in ('open','full','expired')),
  ends_at         timestamptz not null,
  created_at      timestamptz not null default now(),
  constraint group_price_is_a_discount check (group_price <= original_price)
);
create index if not exists group_deals_open_idx
  on public.group_deals (status, ends_at);
create table if not exists public.group_deal_members (
  id         uuid primary key default gen_random_uuid(),
  deal_id    uuid not null references public.group_deals(id) on delete cascade,
  user_id    text not null,
  user_name  text,
  created_at timestamptz not null default now(),
  unique (deal_id, user_id)
);
alter table public.auctions           enable row level security;
alter table public.auction_bids       enable row level security;
alter table public.group_deals        enable row level security;
alter table public.group_deal_members enable row level security;
drop policy if exists auctions_public_read on public.auctions;
create policy auctions_public_read
  on public.auctions for select using (true);
drop policy if exists auction_bids_public_read on public.auction_bids;
create policy auction_bids_public_read
  on public.auction_bids for select using (true);
drop policy if exists group_deals_public_read on public.group_deals;
create policy group_deals_public_read
  on public.group_deals for select using (true);
drop policy if exists group_deal_members_own_read on public.group_deal_members;
create policy group_deal_members_own_read
  on public.group_deal_members for select
  using (user_id = coalesce(auth.jwt() ->> 'sub', ''));
