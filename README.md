# Dabia

A marketplace on Pi Network where the payment is held until the buyer says the
item arrived, and released on a clock when nobody acts.

**Live:** https://dabia-app.vercel.app · **In Pi Browser:** `dabia4490.pinet.com`

---

## The problem this solves

A marketplace where strangers trade only works if the buyer is not asked to go
first on trust. Most Pi marketplaces ask exactly that: the buyer pays, and then
hopes. The seller's side is no better — they ship, and then hope.

Dabia holds the payment between them. That is the whole product; everything
else exists to make the hold resolve fairly.

## How a transaction actually works

States, deadlines, and what happens when nobody acts:

| State | Who moves it | If nobody does |
|---|---|---|
| Paid | Pi confirms the payment server-side before the order row exists | No order is created, and the payment is logged so it cannot go missing |
| Held | — | Clock starts |
| Shipped | Seller marks it | **10 days** from order → buyer is refunded automatically |
| Delivered | Seller marks it | — |
| Confirmed | Buyer confirms receipt → seller is paid | **7 days** from delivery → released to the seller automatically |
| Disputed | Buyer opens a dispute | **Both clocks freeze.** Money stays held |

Two rules that took deliberate work:

- **A seller cannot close a dispute about their own order.** They can refund it
  or mark it resolved, but "I disagree" only records their note — the dispute
  stays open. The party holding the money is not the judge of whether they keep
  it.
- **A parcel in transit has no deadline.** Shipped-but-not-delivered holds
  indefinitely rather than inventing an arrival estimate. Better a hold that
  waits than a clock built on a guess.

The rules are pure functions in [`lib/dabia/escrow.ts`](lib/dabia/escrow.ts),
derived from `created_at` and `status_history` — no extra schema — and covered
by 27 tests including both boundaries of each window.

A release and a refund both go through the same queue — a refund is a payment
to the buyer, not a status change. Nothing is paid out of that queue until the
order itself reads the state that authorises it.

## What is deliberately absent

Claims we cannot back are worth more gone than present. Removed during
development, each after checking whether the structure behind it existed:

- **No trust score.** The old one gave a new seller 35% for zero sales, zero
  reviews and zero history. Sellers now show a real review count or "No reviews
  yet".
- **No "verified" badge** except for accounts that genuinely are. There is no
  verification field on a product row, so nothing claims one.
- **No "counterfeits are structurally blocked"** — there is no such structure.
  What protects the buyer is the hold, and that is what the page says.

## Security

- Pi authentication only. No email, no password, no third-party login.
- Pi transactions only. No fiat anywhere in the app surface.
- The service-role key never reaches the browser; `lib/dabia/db/admin.ts`
  throws if imported in a browser context.
- Identity is resolved **server-side** on every privileged call. Roughly 30
  RPCs take the acting user's id as a parameter, which Pi users (who have no
  Supabase session, so `auth.uid()` is null) could simply assert. Those calls
  now route through `app/api/dabia/me` which resolves the caller from their
  session and passes that, never the client's claim.
- Rate limiting in two layers: in-process, plus a Postgres-backed limiter,
  because Vercel spreads requests across lambda instances and an in-process
  counter alone does nothing in production.
- Seller input is validated by value, not just by field whitelist — see
  [`lib/dabia/listing.ts`](lib/dabia/listing.ts). A price of zero, negative
  stock, or an "original price" below the price (a rise dressed as a discount)
  is refused at the source.
- `npm audit`: 0 vulnerabilities.

## Stack

Next.js 15 (App Router) · TypeScript · Tailwind · Supabase (Postgres + RLS) ·
Pi SDK · Vercel. 40 pages, 20 API routes.

Two surfaces from one deployment: the Pi app at `/`, and **Dabia Discover** at
`/discover` — a public price-comparison site, outside Pi Browser only.

## Running it

```bash
npm install
cp .env.example .env.local   # fill in the values below
npm run dev
```

| Variable | Needed for |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Everything |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Everything (public by design) |
| `SUPABASE_SERVICE_ROLE_KEY` | API routes — server only, never client |
| `PI_API_KEY` | Approving and completing Pi payments |
| `PI_WALLET_PRIVATE_SEED` | Paying sellers (A2U) |
| `PI_TESTNET_API_KEY`, `PI_TESTNET_WALLET_SEED` | The Testnet app's five test payments (`/testnet`). Test network only |
| `PI_TESTNET_VALIDATION_KEY` | Domain check for the Testnet app, if Pi asks for it |
| `CRON_SECRET` | The daily job: unfinished payments, plans that ended, payouts |
| `DABIA_ADMIN_IDS` | User ids allowed into `/admin`, comma separated. Defaults to the owner's account |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | Optional. Device notifications use a key pair derived on the server from the service key when these are not set |

Without the server keys, API routes return `Not configured` (503). That is
correct behaviour, not a fault.

### Database

`supabase/migrations/` is what the live database gets: Supabase is linked to
this repository and applies new files when they reach `main`, each in one
transaction. Every file first checks that it is running on Dabia's database.

The same changes by hand, in order, in the Supabase SQL editor:

1. `db/lock-down-rpcs.sql` — revokes direct RPC execute from `anon` and
   `authenticated`. **Run this first.**
2. `db/trust-and-escrow.sql` — `seller_payouts`, the unique index on
   `pi_payment_id`, stock triggers, and `dabia_rate_limit`.
3. `db/fix-catalogue.sql`
4. `db/auctions-and-group-deals.sql`

`bash db/verify.sh` runs scripts 1 and 2 against a throwaway Postgres 16
cluster — script 2 twice, to prove re-running is safe — and then asserts on
behaviour rather than existence: the order trigger decrements stock,
cancelling restores it, a duplicate `pi_payment_id` is refused, and the
orphaned-payments view isolates exactly the payment with no order. For the
lockdown it grants `anon` execute on an RPC, confirms `anon` can call it, runs
the script, and confirms `anon` cannot — both overloads — while `service_role`
still can. 20 checks.

### Payments

What a payment is for (product, locked price, address, or plan) is written to
`payment_intents` **before** Pi is told to take the money, and everything after
reads that row. A browser that closes half way loses nothing: the next sign-in
or the daily job finishes the payment, or cancels it if Pi never took it. Rules
are in [`lib/dabia/checkout.ts`](lib/dabia/checkout.ts). Plans are one-off
payments for 1, 3 or 12 months; Pi's subscription contracts run on Testnet
only, so nothing renews by itself.

### Tests

```bash
npm run test:trust     # money, plans, offers, coupons, escrow, listings, payouts, admin
```

No network, no database — pure rules, so they run anywhere.

## Status

Auctions and group deals are built and **visibly marked unavailable** rather
than hidden, so the surface does not promise what it is not yet running.

Everything else described above is implemented and verified: 28 routes return
200 with no console or network errors, contrast measured at 0 failures against
WCAG AA in both themes, and 359 checks pass.
