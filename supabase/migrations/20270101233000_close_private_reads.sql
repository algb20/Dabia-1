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

-- 1) إغلاق قراءة الرسائل والإشعارات من خارج التطبيق
do $$
declare
  fn    text;
  sig   text;
  names text[] := array[
    'dm_list_threads', 'dm_get_messages', 'dm_send', 'dm_open_thread',
    'dm_mark_read', 'dm_unread_count',
    'get_notifications', 'notifications_unread', 'mark_notifications_read',
    'list_withdrawals', 'request_withdrawal'
  ];
begin
  foreach fn in array names loop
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
