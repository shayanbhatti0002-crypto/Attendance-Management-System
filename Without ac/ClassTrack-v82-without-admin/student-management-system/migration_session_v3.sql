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
