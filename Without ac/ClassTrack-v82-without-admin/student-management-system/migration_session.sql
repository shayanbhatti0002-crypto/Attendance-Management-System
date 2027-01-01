-- =====================================================================
-- Session Control Panel access  (run ONCE in Supabase -> SQL Editor, after migration_master.sql)
-- Admin Control Panel decides which accounts may use the Session Control Panel
-- in the "without admin" app. Safe to run again; no data is deleted.
-- =====================================================================

create table if not exists public.session_access (
  user_id     uuid primary key references auth.users(id) on delete cascade,
  granted     boolean not null default false,
  granted_at  timestamptz,
  updated_at  timestamptz not null default now()
);

alter table public.session_access enable row level security;
revoke all on public.session_access from anon;
revoke insert, update, delete on public.session_access from authenticated;
grant select on public.session_access to authenticated;

-- a user can only READ their own row; only the admin function below can change it
drop policy if exists session_access_own on public.session_access;
create policy session_access_own on public.session_access for select to authenticated using (user_id = auth.uid());

-- ---------- Admin: list accounts (now with session_access) -------------

create or replace function public.master_accounts(p_token uuid) returns jsonb
language plpgsql security definer set search_path = public, auth as $$
begin
  perform public._master_check(p_token);
  return coalesce((
    select jsonb_agg(to_jsonb(x) order by x.created_at desc)
    from (
      select u.id, u.email, u.created_at, u.last_sign_in_at, u.email_confirmed_at,
             coalesce(s.frozen, false) as frozen, s.frozen_at,
             coalesce(sa.granted, false) as session_access,
             (select count(*) from public.students st where st.user_id = u.id and st.active) as students,
             (select count(*) from public.attendance a where a.user_id = u.id) as records,
             (select max(l.created_at) from public.activity_log l where l.user_id = u.id) as last_activity,
             (select se.institution_name from public.settings se where se.user_id = u.id) as institution
      from auth.users u
      left join public.account_status s on s.user_id = u.id
      left join public.session_access sa on sa.user_id = u.id
    ) x
  ), '[]'::jsonb);
end $$;

-- ---------- Admin: allow / revoke the Session Control Panel ------------

create or replace function public.master_set_session_access(p_token uuid, p_uid uuid, p_granted boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform public._master_check(p_token);
  if not exists (select 1 from auth.users where id = p_uid) then raise exception 'Account not found.'; end if;
  insert into public.session_access (user_id, granted, granted_at, updated_at)
  values (p_uid, p_granted, case when p_granted then now() end, now())
  on conflict (user_id) do update set granted = excluded.granted, granted_at = excluded.granted_at, updated_at = now();
  perform public._log(p_uid, case when p_granted then 'session_access_granted' else 'session_access_revoked' end,
                      case when p_granted then 'Session Control Panel access given from Admin Control Panel' else 'Session Control Panel access taken back from Admin Control Panel' end);
  return jsonb_build_object('ok', true, 'granted', p_granted);
end $$;

do $$
declare f text;
begin
  foreach f in array array['master_accounts(uuid)', 'master_set_session_access(uuid,uuid,boolean)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

-- ---------- Realtime: allow / revoke reaches the open app at once ------

do $$
begin
  begin
    alter publication supabase_realtime add table public.session_access;
  exception when duplicate_object then null;
  end;
end $$;

-- ---------- Session Control Panel: only the accounts the admin allowed ----------
-- Any signed-in user of the app can list / open ONLY accounts with granted = true.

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
      from public.session_access sa join auth.users u on u.id = sa.user_id
      where sa.granted
    ) x
  ), '[]'::jsonb);
end $$;

create or replace function public.session_account(p_uid uuid) returns jsonb
language plpgsql security definer set search_path = public, auth as $$
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  if not exists (select 1 from public.session_access where user_id = p_uid and granted) then raise exception 'session_not_allowed'; end if;
  return jsonb_build_object(
    'user', (select jsonb_build_object('id', u.id, 'email', u.email) from auth.users u where u.id = p_uid),
    'settings', (select to_jsonb(se) from public.settings se where se.user_id = p_uid),
    'students', coalesce((select jsonb_agg(to_jsonb(st) order by st.created_at) from public.students st where st.user_id = p_uid), '[]'::jsonb),
    'attendance', coalesce((select jsonb_agg(jsonb_build_object('student_id', a.student_id, 'date', a.date, 'status', a.status) order by a.date) from public.attendance a where a.user_id = p_uid), '[]'::jsonb)
  );
end $$;

revoke all on function public.session_accounts() from public, anon;
revoke all on function public.session_account(uuid) from public, anon;
grant execute on function public.session_accounts() to authenticated;
grant execute on function public.session_account(uuid) to authenticated;

-- make the new functions visible to the app right away
notify pgrst, 'reload schema';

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

-- =====================================================================
-- Session Control Panel v3: the panel can do everything the Admin Control Panel does
-- (freeze, enter account, email / password, logout, delete, students, attendance, activity)
-- but ONLY for the accounts the admin gave that email (session_grants).
-- Run ONCE in Supabase -> SQL Editor (after migration_session_v2.sql). Safe to run again.
-- =====================================================================

-- accounts list: same fields as the Admin Control Panel list, only granted accounts
create or replace function public.session_accounts() returns jsonb
language plpgsql security definer set search_path = public, auth as $$
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  return coalesce((
    select jsonb_agg(to_jsonb(x) order by x.created_at desc)
    from (
      select u.id, u.email, u.created_at, u.last_sign_in_at, u.email_confirmed_at,
             coalesce(s.frozen, false) as frozen, s.frozen_at,
             (select count(*) from public.students st where st.user_id = u.id and st.active) as students,
             (select count(*) from public.attendance a where a.user_id = u.id) as records,
             (select max(l.created_at) from public.activity_log l where l.user_id = u.id) as last_activity,
             (select se.institution_name from public.settings se where se.user_id = u.id) as institution
      from public.session_grants g
      join auth.users u on u.id = g.target_id
      left join public.account_status s on s.user_id = u.id
      where g.viewer_id = auth.uid()
    ) x
  ), '[]'::jsonb);
end $$;

-- activity: only granted accounts
create or replace function public.session_activity(p_uid uuid default null, p_limit int default 200) returns jsonb
language plpgsql security definer set search_path = public, auth as $$
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  if p_uid is not null and not exists (select 1 from public.session_grants where viewer_id = auth.uid() and target_id = p_uid) then raise exception 'session_not_allowed'; end if;
  return coalesce((
    select jsonb_agg(to_jsonb(x) order by x.created_at desc, x.id desc)
    from (
      select l.id, l.user_id, u.email, l.action, l.detail, l.by_master, l.created_at
      from public.activity_log l left join auth.users u on u.id = l.user_id
      where (p_uid is not null and l.user_id = p_uid)
         or (p_uid is null and l.user_id in (select target_id from public.session_grants where viewer_id = auth.uid()))
      order by l.created_at desc, l.id desc
      limit least(greatest(coalesce(p_limit, 200), 1), 500)
    ) x
  ), '[]'::jsonb);
end $$;

-- one door for every admin action, allowed only on accounts granted to the caller
create or replace function public.session_master(p_fn text, p_args jsonb default '{}'::jsonb) returns jsonb
language plpgsql security definer set search_path = public, auth as $$
declare
  uid uuid; tok uuid; k text; v jsonb; res jsonb;
  parts text[] := array[]::text[];
  allowed text[] := array['master_account','master_account_full','master_attendance','master_set_frozen','master_save_student',
    'master_set_attendance','master_save_settings','master_save_attendance_day','master_delete_day','master_set_credentials',
    'master_logout_user','master_confirm_email','master_delete_account','master_delete_students'];
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  if not (p_fn = any(allowed)) then raise exception 'session_not_allowed'; end if;
  uid := nullif(p_args ->> 'p_uid', '')::uuid;
  if uid is null or not exists (select 1 from public.session_grants where viewer_id = auth.uid() and target_id = uid) then
    raise exception 'session_not_allowed';
  end if;
  insert into public.master_sessions (user_id, expires_at) values (auth.uid(), now() + interval '1 minute') returning token into tok;
  for k, v in select * from jsonb_each(p_args) loop
    if k !~ '^p_[a-z_]+$' or k = 'p_token' or jsonb_typeof(v) = 'null' then continue; end if;
    parts := parts || case
      when k = 'p_ids' then format('%I => %L::uuid[]', k, '{' || coalesce((select string_agg(x, ',') from jsonb_array_elements_text(v) x), '') || '}')
      when jsonb_typeof(v) in ('object', 'array') then format('%I => %L::jsonb', k, v::text)
      when jsonb_typeof(v) in ('boolean', 'number') then format('%I => %s', k, v::text)
      else format('%I => %L', k, v #>> '{}') end;
  end loop;
  execute format('select public.%I(p_token => %L::uuid%s)', p_fn, tok, case when array_length(parts, 1) > 0 then ', ' || array_to_string(parts, ', ') else '' end) into res;
  delete from public.master_sessions where token = tok;
  return res;
end $$;

do $$
declare f text;
begin
  foreach f in array array['session_accounts()', 'session_activity(uuid,int)', 'session_master(text,jsonb)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

notify pgrst, 'reload schema';
