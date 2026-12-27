-- ═══════════════════════════════════════════════════════════════════════════
--  تنظيف كتالوج المنتجات — نفّذه مرّة واحدة في محرّر SQL بلوحة Supabase
--  Catalogue cleanup — run once in the Supabase SQL editor
-- ═══════════════════════════════════════════════════════════════════════════
--
--  WHAT IS WRONG
--
--  The seed script that created the demo catalogue ran five times. The
--  products table holds the same six listings five times over — thirty rows,
--  identical names, sellers, prices and stock, differing only in created_at:
--
--     2026-06-16 14:15:32   ids  1– 6
--     2026-06-16 14:23:58   ids  7–12
--     2026-06-17 21:02:01   ids 13–18
--     2026-06-18 02:05:21   ids 19–24
--     2026-06-18 02:05:34   ids 25–30
--
--  A visitor scrolling the home feed meets Wireless Earbuds Pro five times.
--  It reads as a bug rather than as a thin catalogue, which matters: the
--  Mainnet listing requirements are judged partly on the app looking
--  finished, and this is the first thing anyone sees.
--
--  Row 31 ("Lenovo Legen 5 P") is a genuine seller listing with a real
--  uploaded photo. It is left alone. Note the name looks like a typo for
--  "Legion" — worth fixing from the seller's own account, not from here.
--
--  WHY DEACTIVATE RATHER THAN DELETE
--
--  An order row may reference any of these product ids. Deleting a
--  referenced product would either fail on a foreign key or orphan somebody's
--  order history. Setting active = false hides a listing from the store
--  everywhere the app reads it, breaks nothing, and is reversible in one
--  statement. Delete them later only once you have checked no order points
--  at them.
--
--  Each step prints what it changed, so you can read the result rather than
--  trust this file.
-- ═══════════════════════════════════════════════════════════════════════════


-- ── 1. See the damage before changing anything ─────────────────────────────
select name, count(*) as copies, min(id) as keep_id,
       array_agg(id order by id) as all_ids
from products
group by name
having count(*) > 1
order by copies desc;


-- ── 2. Hide every duplicate, keeping the oldest row of each name ───────────
-- Scoped to seed rows only: seller_user_id is null on all thirty of them and
-- set on every genuine listing, so a real seller's product can never be
-- caught by this even if two of their listings happen to share a name.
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


-- ── 3. Give the surviving demo listings a real photograph ──────────────────
-- Only the four whose photo was checked against the actual product. Each URL
-- was fetched and the image looked at before it was written here; a link that
-- merely returns 200 is not evidence it shows the right thing.
--
-- Coffee Maker Deluxe and Power Bank 20000mAh are deliberately NOT set: no
-- accurate photograph was found for either, and a coffee-bean stock photo on
-- a listing for a coffee machine is a misleading product image. They keep the
-- app's generated plate until somebody uploads the real thing.
--
-- Unsplash images are free to use commercially under the Unsplash License.
-- Serving them from their CDN is fine for a demo catalogue; for a permanent
-- one, upload copies to Supabase storage so the app owns its own media.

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


-- ── 4. Confirm the result ──────────────────────────────────────────────────
select id, name, seller_name, price, active,
       case when image like 'http%' then 'photo' else image end as media
from products
where active
order by id;

-- Expect seven active rows: the six demo listings and the real Lenovo one.
-- Four of the six should read 'photo'; the coffee maker and power bank keep
-- their emoji and will render as a generated plate in the app.


-- ── Undo, if you want the duplicates back ──────────────────────────────────
-- update products set active = true where seller_user_id is null;
