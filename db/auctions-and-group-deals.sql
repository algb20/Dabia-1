-- ═══════════════════════════════════════════════════════════════════════════
--  جداول المزاد والشراء الجماعي — نفّذه في محرّر SQL بلوحة Supabase
--  Auctions and group deals — run once in the Supabase SQL editor
-- ═══════════════════════════════════════════════════════════════════════════
--
--  WHAT IS WRONG
--
--  Probing every table the app reads (28 of them) against the live database
--  found exactly four missing, and all four belong to these two features:
--
--      auctions · auction_bids · group_deals · group_deal_members
--
--  So the Space tab asks for live auctions and open group deals on every
--  visit, Supabase answers 404 (PGRST205, "Could not find the table"), and
--  the UI falls back to "No live auctions right now". Nothing looks broken to
--  a visitor, which is why it went unnoticed — but the features cannot work,
--  and every visit logs two 404s.
--
--  READ THIS BEFORE RUNNING — the tables alone are not enough
--
--  lib/dabia/db/index.ts writes to these tables straight from the browser:
--  createAuction inserts, placeBid updates auctions.current_bid, joinGroupDeal
--  updates members_joined. If these tables were created with the write
--  policies that would make that client code work, anyone could place a bid
--  as anybody, set current_bid to any number, or mark a group deal full —
--  exactly the class of hole that was closed on the other content tables by
--  routing writes through app/api/dabia/* with the service-role key.
--
--  So this migration creates the tables READ-ONLY to the public. Reads work
--  immediately, the 404s stop, and the Space tab shows real auctions as soon
--  as any exist. Writes stay closed until a server route exists for them, the
--  same shape as app/api/dabia/products/route.ts: authenticate the caller,
--  check they own what they are changing, then write with the admin client.
--
--  Until that route is written, creating an auction will fail — which is the
--  safe failure. Do not "fix" it by opening a write policy here.

begin;

-- ── Auctions ───────────────────────────────────────────────────────────────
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

-- The Space tab's query is status = 'live' ordered by ends_at.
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


-- ── Group deals ────────────────────────────────────────────────────────────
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
  -- A "group" price above the normal price is not a deal.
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
  -- Joining twice must not count twice toward members_needed.
  unique (deal_id, user_id)
);


-- ── Row level security ─────────────────────────────────────────────────────
-- Enabled with SELECT policies only. No insert, update or delete policy means
-- those are denied for anon and authenticated alike; the service-role key
-- used by app/api/dabia/* bypasses RLS, so a future server route still works.
-- This is deliberate, not an oversight — see the note at the top.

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

-- Who has joined a deal is not public: a member sees only their own row.
-- The count everyone needs is group_deals.members_joined, which is readable.
drop policy if exists group_deal_members_own_read on public.group_deal_members;
create policy group_deal_members_own_read
  on public.group_deal_members for select
  using (user_id = coalesce(auth.jwt() ->> 'sub', ''));

commit;


-- ── Confirm ────────────────────────────────────────────────────────────────
select c.relname as table_name,
       c.relrowsecurity as rls_on,
       count(p.polname) as policies
from pg_class c
left join pg_policy p on p.polrelid = c.oid
where c.relname in ('auctions','auction_bids','group_deals','group_deal_members')
group by c.relname, c.relrowsecurity
order by c.relname;

-- Expect four rows, rls_on = true, and one policy each (all SELECT).
