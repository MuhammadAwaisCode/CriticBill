-- Read-only verification after migration. Does not itself prove runtime RLS behavior.
select tablename,rowsecurity from pg_tables where schemaname='public' and tablename in ('criticbill_admins','criticbill_demo_requests','criticbill_demo_audit');
select tablename,policyname,roles,cmd,qual,with_check from pg_policies where schemaname='public' and tablename like 'criticbill_%';
select has_function_privilege('anon','public.criticbill_submit_demo(text,text,text,text,boolean,text,text,boolean,jsonb)','execute') as anon_submit_must_be_false,
 has_function_privilege('authenticated','public.criticbill_submit_demo(text,text,text,text,boolean,text,text,boolean,jsonb)','execute') as auth_submit_must_be_false,
 has_function_privilege('service_role','public.criticbill_submit_demo(text,text,text,text,boolean,text,text,boolean,jsonb)','execute') as service_submit_must_be_true,
 has_column_privilege('authenticated','public.criticbill_demo_requests','status','update') as auth_status_grant_must_be_true,
 has_column_privilege('authenticated','public.criticbill_demo_requests','phone','update') as auth_phone_update_must_be_false,
 has_column_privilege('anon','public.criticbill_demo_requests','phone','select') as anon_phone_read_must_be_false;
