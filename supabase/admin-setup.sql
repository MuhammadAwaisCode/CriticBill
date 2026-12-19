-- First create a confirmed user in Supabase Authentication > Users.
-- Replace the email below with YOUR administrator's exact email.
-- Run only in the dedicated CriticBill database; never grant public admin access.
insert into public.criticbill_admins(user_id)
select id from auth.users where lower(email)=lower('REPLACE_WITH_YOUR_ADMIN_EMAIL')
on conflict do nothing;
-- Verify that exactly one intended row exists:
select a.user_id,u.email from public.criticbill_admins a join auth.users u on u.id=a.user_id;
-- To revoke an administrator: delete the matching row by its UUID in SQL Editor.
