-- =====================================================================
-- Session Control Panel v2: admin gives an email access to SPECIFIC accounts
-- Run ONCE in Supabase -> SQL Editor (after migration_session.sql). Safe to run again.
-- =====================================================================

create table if not exists public.session_grants (
  viewer_id  uuid not null references auth.users(id) on delete cascade,   -- the email that uses the Session Control Panel
  target_id  uuid not null references auth.users(id) on delete cascade,   -- an account it may see there
  created_at timestamptz not null default now(),
  primary key (viewer_id, target_id)
);
alter table public.session_grants enable row level security;
revoke all on public.session_grants from anon;
revoke insert, update, delete on public.session_grants from authenticated;
grant select on public.session_grants to authenticated;
drop policy if exists session_grants_own on public.session_grants;
create policy session_grants_own on public.session_grants for select to authenticated using (viewer_id = auth.uid());

-- ---------- Admin: accounts list (with the emails each one can see) ----

create or replace function public.master_accounts(p_token uuid) returns jsonb
language plpgsql security definer set search_path = public, auth as $$
begin
  perform public._master_check(p_token);
  return coalesce((
    select jsonb_agg(to_jsonb(x) order by x.created_at desc)
    from (
      select u.id, u.email, u.created_at, u.last_sign_in_at, u.email_confirmed_at,
             coalesce(s.frozen, false) as frozen, s.frozen_at,
             exists (select 1 from public.session_grants g where g.viewer_id = u.id) as session_access,
             coalesce((select jsonb_agg(t.email order by t.email) from public.session_grants g join auth.users t on t.id = g.target_id where g.viewer_id = u.id), '[]'::jsonb) as session_emails,
             (select count(*) from public.students st where st.user_id = u.id and st.active) as students,
             (select count(*) from public.attendance a where a.user_id = u.id) as records,
             (select max(l.created_at) from public.activity_log l where l.user_id = u.id) as last_activity,
             (select se.institution_name from public.settings se where se.user_id = u.id) as institution
      from auth.users u
      left join public.account_status s on s.user_id = u.id
    ) x
  ), '[]'::jsonb);
end $$;

-- ---------- Admin: set which accounts an email can see ------------------

create or replace function public.master_set_session_grants(p_token uuid, p_viewer uuid, p_emails text[]) returns jsonb
language plpgsql security definer set search_path = public, auth as $$
declare ems text[]; missing text[]; n int;
begin
  perform public._master_check(p_token);
  if not exists (select 1 from auth.users where id = p_viewer) then raise exception 'Account not found.'; end if;
  select coalesce(array_agg(distinct lower(btrim(e))) filter (where btrim(e) <> ''), '{}') into ems from unnest(coalesce(p_emails, '{}')) e;
  delete from public.session_grants where viewer_id = p_viewer;
  insert into public.session_grants (viewer_id, target_id)
    select p_viewer, u.id from auth.users u where lower(u.email) = any(ems) on conflict do nothing;
  select coalesce(array_agg(e), '{}') into missing from unnest(ems) e where not exists (select 1 from auth.users u where lower(u.email) = e);
  select count(*) into n from public.session_grants where viewer_id = p_viewer;
  insert into public.session_access (user_id, granted, granted_at, updated_at) values (p_viewer, n > 0, case when n > 0 then now() end, now())
    on conflict (user_id) do update set granted = excluded.granted, granted_at = excluded.granted_at, updated_at = now();
  perform public._log(p_viewer, case when n > 0 then 'session_access_granted' else 'session_access_revoked' end,
                      case when n > 0 then 'Session Control Panel: can see ' || n || ' account(s)' else 'Session Control Panel access removed' end);
  return jsonb_build_object('ok', true, 'count', n, 'missing', to_jsonb(missing));
end $$;

-- ---------- Session Control Panel: only the accounts granted to ME ------

create or replace function public.session_accounts() returns jsonb
language plpgsql security definer set search_path = public, auth as $$
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  return coalesce((
    select jsonb_agg(to_jsonb(x) order by x.email)
    from (
      select u.id, u.email, u.last_sign_in_at,
             (select se.institution_name from public.settings se where se.user_id = u.id) as institution,
             (select count(*) from public.students st where st.user_id = u.id and st.active) as students,
             (select count(*) from public.attendance a where a.user_id = u.id) as records
      from public.session_grants g join auth.users u on u.id = g.target_id
      where g.viewer_id = auth.uid()
    ) x
  ), '[]'::jsonb);
end $$;

create or replace function public.session_account(p_uid uuid) returns jsonb
language plpgsql security definer set search_path = public, auth as $$
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  if not exists (select 1 from public.session_grants where viewer_id = auth.uid() and target_id = p_uid) then raise exception 'session_not_allowed'; end if;
  return jsonb_build_object(
    'user', (select jsonb_build_object('id', u.id, 'email', u.email) from auth.users u where u.id = p_uid),
    'settings', (select to_jsonb(se) from public.settings se where se.user_id = p_uid),
    'students', coalesce((select jsonb_agg(to_jsonb(st) order by st.created_at) from public.students st where st.user_id = p_uid), '[]'::jsonb),
    'attendance', coalesce((select jsonb_agg(jsonb_build_object('student_id', a.student_id, 'date', a.date, 'status', a.status) order by a.date) from public.attendance a where a.user_id = p_uid), '[]'::jsonb)
  );
end $$;

do $$
declare f text;
begin
  foreach f in array array['master_accounts(uuid)', 'master_set_session_grants(uuid,uuid,text[])', 'session_accounts()', 'session_account(uuid)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

do $$
begin
  begin
    alter publication supabase_realtime add table public.session_grants;
  exception when duplicate_object then null;
  end;
end $$;

notify pgrst, 'reload schema';
