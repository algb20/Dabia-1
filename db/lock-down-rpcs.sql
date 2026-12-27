-- ═══════════════════════════════════════════════════════════════════════════
-- إغلاق الدوالّ التي تصدّق هوية المتصفّح
--
-- شغّل هذا في محرّر SQL في Supabase. آمن للتكرار.
--
-- ── المشكلة، مقيسةً لا مفترَضة ─────────────────────────────────────────────
-- These functions take the acting user's id as a parameter: p_me, p_user,
-- p_sender. Pi users hold no Supabase session, so auth.uid() is null inside
-- the database and the functions have nothing to check that parameter
-- against. They believe it.
--
-- Measured against production on 2026-12-27 with nothing but the publishable
-- key, which ships in every browser:
--
--   POST /rest/v1/rpc/dm_list_threads   {"p_me": 1}
--     → that user's message threads, with the other party's username and
--       avatar URL
--   POST /rest/v1/rpc/get_notifications {"p_me": 1, "p_limit": 5}
--     → that user's notifications, including order details
--
-- Iterating the id space reads the application's private correspondence.
-- (The admin_* functions were probed too and correctly refused with
-- "admin only", so the gap was per-function, not global.)
--
-- ── الإصلاح ────────────────────────────────────────────────────────────────
-- The application no longer calls these from the browser: every one now goes
-- through /api/dabia/me, which establishes identity from a verified Pi token
-- or a Supabase JWT and passes the caller's own id. That fixes our client. It
-- does not fix anyone else's — the functions stay reachable by anybody who
-- posts to the REST endpoint directly, which is what the measurement above
-- did. Only revoking execute closes it.
--
-- service_role keeps execute, so the route keeps working. Run this and the
-- app behaves exactly as it does now; what stops working is calling these
-- from outside it.
-- ═══════════════════════════════════════════════════════════════════════════

begin;

do $$
declare
  fn    text;
  sig   text;
  names text[] := array[
    -- الرسائل الخاصّة
    'dm_list_threads', 'dm_get_messages', 'dm_send', 'dm_open_thread',
    'dm_mark_read', 'dm_unread_count',
    -- الإشعارات
    'get_notifications', 'notifications_unread', 'mark_notifications_read',
    -- السحوبات
    'list_withdrawals', 'request_withdrawal'
  ];
begin
  foreach fn in array names loop
    -- A function may be overloaded; revoke on every signature of the name.
    for sig in
      select p.oid::regprocedure::text
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.proname = fn
    loop
      execute format('revoke execute on function %s from public, anon, authenticated', sig);
      execute format('grant  execute on function %s to service_role', sig);
      raise notice 'أُغلقت: %', sig;
    end loop;
  end loop;
end $$;

commit;

-- ═══════════════════════════════════════════════════════════════════════════
-- التحقّق — يجب ألّا يظهر anon أو authenticated في أيّ سطر
-- ═══════════════════════════════════════════════════════════════════════════
select
  p.proname                                             as function_name,
  coalesce(
    (select string_agg(distinct a.grantee, ', ' order by a.grantee)
     from aclexplode(p.proacl) e
     join lateral (select pg_get_userbyid(e.grantee) as grantee) a on true
     where e.privilege_type = 'EXECUTE'),
    '(none — owner only)'
  )                                                     as can_execute
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in (
    'dm_list_threads', 'dm_get_messages', 'dm_send', 'dm_open_thread',
    'dm_mark_read', 'dm_unread_count',
    'get_notifications', 'notifications_unread', 'mark_notifications_read',
    'list_withdrawals', 'request_withdrawal'
  )
order by p.proname;

-- ملاحظة: الدوالّ الإدارية (admin_list_withdrawals, admin_list_reports,
-- mark_withdrawal_paid, admin_resolve_report) تُركت كما هي عمداً — اختُبرت
-- فردّت "admin only"، أي أنها تتحقّق فعلاً من الصلاحية داخلها.
