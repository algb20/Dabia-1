-- Already applied to Dabia's database on 2026-07-30. Kept so the history matches; it will not run again.

-- التصحيح: منح SELECT على مستوى الجدول يغطّي كل الأعمدة، فلا يكفي REVOKE عمودي.
-- نزيل منح الجدول الكامل ونمنح صراحةً الأعمدة الآمنة فقط (بلا wallet_balance/phone).
-- service_role غير متأثّر (يقرأ عبره مسار /api/dabia/wallet).
REVOKE SELECT ON public.users FROM anon, authenticated;
GRANT SELECT (
  id, username, emall, role, status, created_at, country, city, pi_uid,
  store_name, profile, auth_id, avatar_url, bio, website_url, social_links,
  account_type, hide_location
) ON public.users TO anon, authenticated;
