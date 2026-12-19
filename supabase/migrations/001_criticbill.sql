-- Apply once to a dedicated CriticBill Supabase project, as database owner.
begin;
create table public.criticbill_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
create table public.criticbill_demo_requests (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 2 and 80),
  phone text not null check (phone ~ '^\+923[0-9]{9}$'),
  business text not null check (char_length(trim(business)) between 2 and 120),
  email text check (char_length(email) between 3 and 254),
  plan text not null check (plan in ('saas','basic','standard','audit','unsure')),
  attribution jsonb not null default '{}',
  marketing_at timestamptz check (marketing_at is null or email is not null),
  confirmed_at timestamptz check (confirmed_at is null or marketing_at is not null),
  invite_status text check (invite_status in ('accepted','failed')),
  consent_at timestamptz not null default now(),
  consent_version text not null default 'demo-marketing-v4',
  network_hash text not null check (network_hash ~ '^[a-f0-9]{64}$'),
  status text not null default 'new' check (status in ('new','contacted','scheduled','closed')),
  notification_status text not null default 'pending' check (notification_status in ('pending','accepted','failed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index criticbill_demo_recent on public.criticbill_demo_requests(created_at desc,id desc);
create index criticbill_demo_phone on public.criticbill_demo_requests(phone,created_at desc);
create index criticbill_demo_network on public.criticbill_demo_requests(network_hash,created_at desc);
create table public.criticbill_demo_audit (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.criticbill_demo_requests(id) on delete cascade,
  actor_id uuid references auth.users(id) on delete set null,
  old_status text not null, new_status text not null,
  created_at timestamptz not null default now()
);
alter table public.criticbill_admins enable row level security;
alter table public.criticbill_demo_requests enable row level security;
alter table public.criticbill_demo_audit enable row level security;
revoke all on public.criticbill_admins,public.criticbill_demo_requests,public.criticbill_demo_audit from public,anon,authenticated,service_role;
grant select (user_id) on public.criticbill_admins to authenticated;
create policy criticbill_admin_self on public.criticbill_admins for select to authenticated using (user_id = (select auth.uid()));
-- MFA is enforced in the database, not just the web UI.
create function public.criticbill_is_admin() returns boolean language sql stable security invoker set search_path = '' as $$
  select coalesce((select auth.jwt())->>'aal' = 'aal2', false)
     and exists (select 1 from public.criticbill_admins a where a.user_id = (select auth.uid()));
$$;
revoke all on function public.criticbill_is_admin() from public,anon,authenticated,service_role;
grant execute on function public.criticbill_is_admin() to authenticated;
grant select (id,name,phone,business,email,plan,attribution,marketing_at,confirmed_at,invite_status,consent_at,consent_version,status,notification_status,created_at,updated_at),update(status) on public.criticbill_demo_requests to authenticated;
create policy criticbill_admin_read on public.criticbill_demo_requests for select to authenticated using ((select public.criticbill_is_admin()));
create policy criticbill_admin_update on public.criticbill_demo_requests for update to authenticated using ((select public.criticbill_is_admin())) with check ((select public.criticbill_is_admin()));
grant select on public.criticbill_demo_audit to authenticated;
create policy criticbill_admin_audit on public.criticbill_demo_audit for select to authenticated using ((select public.criticbill_is_admin()));
grant select,insert on public.criticbill_demo_requests to service_role;
grant update(notification_status,invite_status,confirmed_at) on public.criticbill_demo_requests to service_role;
create function public.criticbill_audit_status() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status is distinct from old.status then
    new.updated_at := now();
    insert into public.criticbill_demo_audit(request_id,actor_id,old_status,new_status)
      values(old.id,auth.uid(),old.status,new.status);
  end if;
  return new;
end; $$;
revoke all on function public.criticbill_audit_status() from public,anon,authenticated,service_role;
create trigger criticbill_status_audit before update of status on public.criticbill_demo_requests for each row execute function public.criticbill_audit_status();
-- One short transaction serializes checks and writes across application instances.
create function public.criticbill_submit_demo(p_name text,p_phone text,p_business text,p_network text,p_consent boolean,p_email text,p_plan text,p_marketing boolean,p_tags jsonb)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare v_id uuid;
begin
  if p_consent is distinct from true then raise exception 'Consent required'; end if;
  perform pg_catalog.pg_advisory_xact_lock(814203602);
  if exists (select 1 from public.criticbill_demo_requests where phone=p_phone and created_at>now()-interval '15 minutes') then
    return jsonb_build_object('result','duplicate');
  end if;
  if (select count(*) from public.criticbill_demo_requests where created_at>now()-interval '1 hour') >= 100
    or (select count(*) from public.criticbill_demo_requests where network_hash=p_network and created_at>now()-interval '1 hour') >= 10
    or (select count(*) from public.criticbill_demo_requests where phone=p_phone and created_at>now()-interval '1 day') >= 3 then
    return jsonb_build_object('result','limited');
  end if;
  if p_marketing and exists(select 1 from public.criticbill_demo_requests where email=p_email and marketing_at>now()-interval '24 hours' offset 2) then
    return jsonb_build_object('result','limited');
  end if;
  insert into public.criticbill_demo_requests(name,phone,business,network_hash,email,plan,marketing_at,attribution)
    values (p_name,p_phone,p_business,p_network,p_email,p_plan,case when p_marketing then now() end,p_tags) returning id into v_id;
  return jsonb_build_object('result','created','id',v_id);
end; $$;
revoke all on function public.criticbill_submit_demo(text,text,text,text,boolean,text,text,boolean,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.criticbill_submit_demo(text,text,text,text,boolean,text,text,boolean,jsonb) to service_role;
commit;
