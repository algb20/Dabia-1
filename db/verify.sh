#!/usr/bin/env bash
# ═══════════════════════════════════════════════════════════════════════════
# تشغيل سكربتَي القاعدة على Postgres مؤقّت، والتحقّق من سلوكهما
#
# ── لماذا ─────────────────────────────────────────────────────────────────
# These scripts run by hand in the Supabase SQL editor against the live
# database. "It looks idempotent" and "the columns look right" are not good
# enough for a file that creates the table money passes through. A SQL parser
# is not good enough either — sqlglot rejects `language sql security definer`,
# which Postgres accepts.
#
# So: a throwaway cluster, the baseline tables the script assumes, the script
# itself, then the script a second time to prove re-running is safe, then
# assertions on what it built and how it behaves.
#
#   bash db/verify.sh
#
# Needs postgresql-16 locally. Prints a count and exits non-zero on failure.
# ═══════════════════════════════════════════════════════════════════════════
set -uo pipefail

PGBIN="${PGBIN:-/usr/lib/postgresql/16/bin}"
PGDATA="${PGDATA:-/var/tmp/dabia-verify-$$}"
PORT="${PORT:-54399}"
SOCK=/var/tmp
DB=dabia_verify
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

pass=0; fail=0
ok()   { pass=$((pass+1)); echo "  ✅ $1"; }
bad()  { fail=$((fail+1)); echo "  ❌ $1"; }
q()    { psql -h "$SOCK" -p "$PORT" -U postgres -d "$DB" -t -A -c "$1" 2>&1; }
want() { local got; got="$(q "$2")"; [ "$got" = "$3" ] && ok "$1" || bad "$1 — توقّعت «$3» ووجدت «$got»"; }
fails(){ local out; out="$(q "$2")"; case "$out" in *ERROR*) ok "$1";; *) bad "$1 — لم يُرفض: «$(echo "$out"|head -1)»";; esac; }

cleanup() {
  su postgres -c "$PGBIN/pg_ctl -D $PGDATA stop -m immediate" >/dev/null 2>&1 || true
  rm -rf "$PGDATA"
}
trap cleanup EXIT

[ -x "$PGBIN/initdb" ] || { echo "postgresql-16 غير مثبَّت في $PGBIN"; exit 2; }

echo "── تهيئة نسخة مؤقّتة ──"
id -u postgres >/dev/null 2>&1 || useradd -m postgres
rm -rf "$PGDATA"; mkdir -p "$PGDATA"; chown postgres "$PGDATA"; chmod 700 "$PGDATA"
su postgres -c "$PGBIN/initdb -D $PGDATA -A trust --encoding=UTF8 -U postgres" >/dev/null 2>&1 \
  || { echo "فشل initdb"; exit 2; }
su postgres -c "$PGBIN/pg_ctl -D $PGDATA -o '-p $PORT -k $SOCK' -l $PGDATA/pg.log start -w" >/dev/null 2>&1 \
  || { echo "فشل تشغيل الخادم"; exit 2; }
psql -h "$SOCK" -p "$PORT" -U postgres -q -c "create database $DB;" >/dev/null 2>&1

# ── البنية التي يفترضها السكربت موجودةً مسبقاً ──
psql -h "$SOCK" -p "$PORT" -U postgres -d "$DB" -q >/dev/null 2>&1 << 'SQL'
create role anon; create role authenticated; create role service_role;
create schema if not exists auth;
create table public.users (
  id bigint generated always as identity primary key,
  pi_uid text, username text, account_type text default 'standard');
create table public.products (
  id bigint generated always as identity primary key,
  seller_user_id bigint, name text, price numeric, stock integer default 0,
  rating numeric default 0, review_count integer default 0, active boolean default true);
create table public.orders (
  id bigint generated always as identity primary key,
  user_id bigint, seller_user_id bigint, product_id bigint,
  total_price numeric, quantity integer default 1,
  status text default 'pending', escrow_status text,
  pi_payment_id text, pi_tx_id text, tracking_note text,
  status_history jsonb default '[]'::jsonb, escrow_released_at timestamptz,
  created_at timestamptz default now(), updated_at timestamptz default now());
create table public.order_disputes (
  id bigint generated always as identity primary key,
  order_id bigint, buyer_id bigint, seller_id bigint, reason text,
  description text, status text default 'open', resolution_note text,
  resolved_at timestamptz, created_at timestamptz default now());
create table public.product_reviews (
  id bigint generated always as identity primary key,
  product_id bigint, user_id bigint, rating numeric, created_at timestamptz default now());
SQL

echo ""
echo "── تنفيذ السكربت ──"
if psql -h "$SOCK" -p "$PORT" -U postgres -d "$DB" -v ON_ERROR_STOP=1 -q \
     -f "$ROOT/db/trust-and-escrow.sql" >/dev/null 2>&1
then ok "ينفَّذ بلا خطأ"
else bad "فشل التنفيذ"; psql -h "$SOCK" -p "$PORT" -U postgres -d "$DB" -v ON_ERROR_STOP=1 \
       -f "$ROOT/db/trust-and-escrow.sql" 2>&1 | grep -m3 ERROR; fi

# إعادة التشغيل: ادّعاء يجب إثباته لا تكراره
if psql -h "$SOCK" -p "$PORT" -U postgres -d "$DB" -v ON_ERROR_STOP=1 -q \
     -f "$ROOT/db/trust-and-escrow.sql" >/dev/null 2>&1
then ok "قابل لإعادة التشغيل"
else bad "التشغيل الثاني يفشل — ليس idempotent"; fi

echo ""
echo "── ما بناه ──"
for t in seller_payouts rate_limits pi_payments_in; do
  want "جدول $t" "select count(*) from information_schema.tables where table_schema='public' and table_name='$t';" "1"
done
want "عمود المستفيد" \
  "select count(*) from information_schema.columns where table_name='seller_payouts' and column_name='payee_user_id';" "1"
want "عرض الأيتام" \
  "select count(*) from information_schema.views where table_schema='public' and table_name='orphaned_payments';" "1"

echo ""
echo "── السلوك، لا الوجود ──"
q "insert into public.users (pi_uid, username) values ('uid-b','buyer'),('uid-s','seller');" >/dev/null
q "insert into public.products (seller_user_id, name, price, stock) values (2,'Item',10,3);" >/dev/null

q "insert into public.orders (user_id, seller_user_id, product_id, total_price, quantity, status, escrow_status, pi_payment_id)
   values (1,2,1,10,1,'confirmed','held','pay-001');" >/dev/null
want "الطلب يخصم المخزون" "select stock from public.products where id=1;" "2"

q "update public.orders set status='cancelled', escrow_status='refunded' where pi_payment_id='pay-001';" >/dev/null
want "الإلغاء يُعيد الوحدة" "select stock from public.products where id=1;" "3"

fails "نفس pi_payment_id مرفوض" \
  "insert into public.orders (user_id, seller_user_id, product_id, total_price, pi_payment_id) values (1,2,1,10,'pay-001');"

q "insert into public.pi_payments_in (pi_payment_id, pi_uid, amount) values ('pay-001','uid-b',10),('pay-ORPHAN','uid-b',25);" >/dev/null
want "العرض يعزل اليتيمة وحدها" "select pi_payment_id from public.orphaned_payments;" "pay-ORPHAN"

q "insert into public.seller_payouts (order_id, seller_user_id, amount, reason) values (1,2,10,'escrow_release');" >/dev/null
want "payee فارغ يعني البائع" "select coalesce(payee_user_id::text,'null') from public.seller_payouts where order_id=1;" "null"
fails "صفّ دفع واحد لكل طلب" \
  "insert into public.seller_payouts (order_id, seller_user_id, payee_user_id, amount, reason) values (1,2,1,10,'buyer_refund');"
fails "قيد الحالة يرفض قيمة غريبة" \
  "insert into public.seller_payouts (order_id, seller_user_id, amount, status) values (99,2,5,'whatever');"

echo ""
echo "── lock-down-rpcs.sql: ثغرة الخصوصية ──"
# دالّتان بحِملين، مفتوحتان لـpublic/anon/authenticated كما كانتا في الإنتاج
q "create function public.dm_list_threads(p_me bigint) returns text language sql as \$\$ select 'x' \$\$;" >/dev/null
q "create function public.dm_list_threads(p_me bigint, p_limit int) returns text language sql as \$\$ select 'x' \$\$;" >/dev/null
q "create function public.get_notifications(p_user bigint) returns text language sql as \$\$ select 'x' \$\$;" >/dev/null
q "grant execute on function public.dm_list_threads(bigint) to public, anon, authenticated;" >/dev/null
q "grant execute on function public.dm_list_threads(bigint,int) to public, anon, authenticated;" >/dev/null
q "grant execute on function public.get_notifications(bigint) to public, anon, authenticated;" >/dev/null

want "قبل الإغلاق: anon يستطيع" \
  "select has_function_privilege('anon','public.dm_list_threads(bigint)','execute')::text;" "true"

if psql -h "$SOCK" -p "$PORT" -U postgres -d "$DB" -v ON_ERROR_STOP=1 -q \
     -f "$ROOT/db/lock-down-rpcs.sql" >/dev/null 2>&1
then ok "سكربت الإغلاق ينفَّذ"; else bad "سكربت الإغلاق يفشل"; fi

want "anon مُغلَق" \
  "select has_function_privilege('anon','public.dm_list_threads(bigint)','execute')::text;" "false"
want "authenticated مُغلَق" \
  "select has_function_privilege('authenticated','public.get_notifications(bigint)','execute')::text;" "false"
want "الحِمل الثاني مُغلَق أيضاً" \
  "select has_function_privilege('anon','public.dm_list_threads(bigint,int)','execute')::text;" "false"
want "service_role ما زال يعمل" \
  "select has_function_privilege('service_role','public.dm_list_threads(bigint)','execute')::text;" "true"

echo ""
echo "نجح $pass · فشل $fail"
[ "$fail" -eq 0 ] || exit 1
