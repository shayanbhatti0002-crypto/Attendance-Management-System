-- =====================================================================
-- Master Control – run ONCE in Supabase > SQL Editor (after schema.sql).
-- Safe to run again: it never deletes data and keeps the master password you set.
--
-- Adds:
--   * account_status  : freeze / unfreeze any account
--   * activity_log    : automatic log of what every account does
--   * master_* functions : the ONLY way to see/change other accounts, locked by the master password
--
-- Default master password: zxcvbnm
-- To change it later, run (with your new password):
--   update public.master_config set pw_hash = extensions.crypt('NEW_PASSWORD', extensions.gen_salt('bf'));
-- =====================================================================

create extension if not exists pgcrypto with schema extensions;

-- ---------- Tables ---------------------------------------------------

create table if not exists public.master_config (
  id       boolean primary key default true check (id),
  pw_hash  text not null
);
insert into public.master_config (id, pw_hash)
values (true, extensions.crypt('zxcvbnm', extensions.gen_salt('bf')))
on conflict (id) do nothing;

create table if not exists public.master_sessions (
  token       uuid primary key default gen_random_uuid(),
  user_id     uuid not null,
  expires_at  timestamptz not null
);

create table if not exists public.master_attempts (
  user_id      uuid primary key,
  fails        int not null default 0,
  locked_until timestamptz
);

create table if not exists public.account_status (
  user_id     uuid primary key references auth.users(id) on delete cascade,
  frozen      boolean not null default false,
  frozen_at   timestamptz,
  updated_at  timestamptz not null default now()
);

-- no foreign key on purpose: deleting an account must not be blocked by (or fail on) its log rows
create table if not exists public.activity_log (
  id          bigint generated always as identity primary key,
  user_id     uuid not null,
  action      text not null,
  detail      text not null default '',
  by_master   boolean not null default false,
  created_at  timestamptz not null default now()
);
create index if not exists activity_log_time_idx on public.activity_log (created_at desc);
create index if not exists activity_log_user_idx on public.activity_log (user_id, created_at desc);

alter table public.master_config   enable row level security;
alter table public.master_sessions enable row level security;
alter table public.master_attempts enable row level security;
alter table public.activity_log    enable row level security;
alter table public.account_status  enable row level security;

revoke all on public.master_config, public.master_sessions, public.master_attempts, public.activity_log from anon, authenticated;
revoke all on public.account_status from anon;
revoke insert, update, delete on public.account_status from authenticated;
grant select on public.account_status to authenticated;

-- a user may read ONLY their own status row (the app uses it to show the "frozen" screen)
drop policy if exists account_status_own on public.account_status;
create policy account_status_own on public.account_status for select to authenticated using (user_id = auth.uid());

-- ---------- Frozen accounts are locked out of their own data ---------

create or replace function public.is_frozen() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select frozen from public.account_status where user_id = auth.uid()), false)
$$;
revoke all on function public.is_frozen() from public, anon;
grant execute on function public.is_frozen() to authenticated;

drop policy if exists students_select on public.students;
drop policy if exists students_insert on public.students;
drop policy if exists students_update on public.students;
drop policy if exists students_delete on public.students;
create policy students_select on public.students for select to authenticated using (user_id = auth.uid() and not (select public.is_frozen()));
create policy students_insert on public.students for insert to authenticated with check (user_id = auth.uid() and not (select public.is_frozen()));
create policy students_update on public.students for update to authenticated using (user_id = auth.uid() and not (select public.is_frozen())) with check (user_id = auth.uid() and not (select public.is_frozen()));
create policy students_delete on public.students for delete to authenticated using (user_id = auth.uid() and not (select public.is_frozen()));

drop policy if exists attendance_select on public.attendance;
drop policy if exists attendance_insert on public.attendance;
drop policy if exists attendance_update on public.attendance;
drop policy if exists attendance_delete on public.attendance;
create policy attendance_select on public.attendance for select to authenticated using (user_id = auth.uid() and not (select public.is_frozen()));
create policy attendance_insert on public.attendance for insert to authenticated
  with check (user_id = auth.uid() and not (select public.is_frozen())
    and exists (select 1 from public.students s where s.id = student_id and s.user_id = auth.uid()));
create policy attendance_update on public.attendance for update to authenticated
  using (user_id = auth.uid() and not (select public.is_frozen()))
  with check (user_id = auth.uid() and not (select public.is_frozen())
    and exists (select 1 from public.students s where s.id = student_id and s.user_id = auth.uid()));
create policy attendance_delete on public.attendance for delete to authenticated using (user_id = auth.uid() and not (select public.is_frozen()));

drop policy if exists settings_select on public.settings;
drop policy if exists settings_insert on public.settings;
drop policy if exists settings_update on public.settings;
create policy settings_select on public.settings for select to authenticated using (user_id = auth.uid() and not (select public.is_frozen()));
create policy settings_insert on public.settings for insert to authenticated with check (user_id = auth.uid() and not (select public.is_frozen()));
create policy settings_update on public.settings for update to authenticated using (user_id = auth.uid() and not (select public.is_frozen())) with check (user_id = auth.uid() and not (select public.is_frozen()));

-- ---------- Automatic activity log -----------------------------------

create or replace function public._log(p_uid uuid, p_action text, p_detail text) returns void
language sql security definer set search_path = public as $$
  insert into public.activity_log (user_id, action, detail, by_master)
  values (p_uid, p_action, left(coalesce(p_detail, ''), 400), coalesce(current_setting('app.by_master', true), '') = '1')
$$;
revoke all on function public._log(uuid, text, text) from public, anon, authenticated;

-- students: one summary line per user per statement (an import of 100 students = one line)
create or replace function public.trg_students_ins() returns trigger
language plpgsql security definer set search_path = public as $$
declare r record;
begin
  for r in select user_id, count(*) n, string_agg(name, ', ' order by name) names from new_rows group by user_id loop
    perform public._log(r.user_id, 'students_added', r.n || ' student(s): ' || r.names);
  end loop;
  return null;
end $$;

create or replace function public.trg_students_upd() returns trigger
language plpgsql security definer set search_path = public as $$
declare r record;
begin
  for r in
    select n.user_id,
      count(*) filter (where o.active and not n.active) removed,
      string_agg(n.name, ', ') filter (where o.active and not n.active) removed_names,
      count(*) filter (where not o.active and n.active) restored,
      string_agg(n.name, ', ') filter (where not o.active and n.active) restored_names,
      count(*) filter (where o.active = n.active and (o.name, o.father_name, o.roll_no, o.class_name) is distinct from (n.name, n.father_name, n.roll_no, n.class_name)) edited,
      string_agg(n.name || ' (roll ' || n.roll_no || ')', ', ') filter (where o.active = n.active and (o.name, o.father_name, o.roll_no, o.class_name) is distinct from (n.name, n.father_name, n.roll_no, n.class_name)) edited_names
    from new_rows n join old_rows o on o.id = n.id
    group by n.user_id
  loop
    if r.removed  > 0 then perform public._log(r.user_id, 'students_removed',  r.removed  || ' student(s): ' || r.removed_names);  end if;
    if r.restored > 0 then perform public._log(r.user_id, 'students_restored', r.restored || ' student(s): ' || r.restored_names); end if;
    if r.edited   > 0 then perform public._log(r.user_id, 'students_edited',   r.edited   || ' student(s): ' || r.edited_names);   end if;
  end loop;
  return null;
end $$;

create or replace function public.trg_students_del() returns trigger
language plpgsql security definer set search_path = public as $$
declare r record;
begin
  for r in select user_id, count(*) n from old_rows group by user_id loop
    perform public._log(r.user_id, 'students_deleted', r.n || ' student(s) permanently deleted');
  end loop;
  return null;
end $$;

-- attendance: one line per user per date per statement
create or replace function public.trg_att_ins() returns trigger
language plpgsql security definer set search_path = public as $$
declare r record;
begin
  for r in select user_id, date, count(*) n, count(*) filter (where status = 'present') p, count(*) filter (where status = 'leave') l, count(*) filter (where status = 'absent') a
           from new_rows group by user_id, date loop
    perform public._log(r.user_id, 'attendance_saved', r.date || ': ' || r.n || ' new record(s) (Present ' || r.p || ', Leave ' || r.l || ', Absent ' || r.a || ')');
  end loop;
  return null;
end $$;

create or replace function public.trg_att_upd() returns trigger
language plpgsql security definer set search_path = public as $$
declare r record;
begin
  for r in select n.user_id, n.date, count(*) c from new_rows n join old_rows o on o.id = n.id where o.status is distinct from n.status group by n.user_id, n.date loop
    perform public._log(r.user_id, 'attendance_changed', r.date || ': ' || r.c || ' record(s) changed');
  end loop;
  return null;
end $$;

create or replace function public.trg_att_del() returns trigger
language plpgsql security definer set search_path = public as $$
declare r record;
begin
  for r in select user_id, date, count(*) n from old_rows group by user_id, date loop
    perform public._log(r.user_id, 'attendance_deleted', r.date || ': ' || r.n || ' record(s) deleted');
  end loop;
  return null;
end $$;

alter table public.settings add column if not exists id_field text not null default 'gr' check (id_field in ('roll','gr','serial'));

create or replace function public.trg_settings_upd() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (old.institution_name, old.default_class, old.leave_counts_present, old.id_field) is distinct from (new.institution_name, new.default_class, new.leave_counts_present, new.id_field) then
    perform public._log(new.user_id, 'settings_changed', 'Institution: ' || new.institution_name || ' · Default class: ' || coalesce(nullif(new.default_class, ''), '—') || ' · Leave counts as attended: ' || case when new.leave_counts_present then 'yes' else 'no' end || ' · Student number: ' || new.id_field);
  end if;
  return null;
end $$;

revoke all on function public.trg_students_ins(), public.trg_students_upd(), public.trg_students_del(),
  public.trg_att_ins(), public.trg_att_upd(), public.trg_att_del(), public.trg_settings_upd() from public, anon, authenticated;

drop trigger if exists log_students_ins on public.students;
drop trigger if exists log_students_upd on public.students;
drop trigger if exists log_students_del on public.students;
drop trigger if exists log_att_ins on public.attendance;
drop trigger if exists log_att_upd on public.attendance;
drop trigger if exists log_att_del on public.attendance;
drop trigger if exists log_settings_upd on public.settings;

create trigger log_students_ins after insert on public.students referencing new table as new_rows for each statement execute function public.trg_students_ins();
create trigger log_students_upd after update on public.students referencing old table as old_rows new table as new_rows for each statement execute function public.trg_students_upd();
create trigger log_students_del after delete on public.students referencing old table as old_rows for each statement execute function public.trg_students_del();
create trigger log_att_ins after insert on public.attendance referencing new table as new_rows for each statement execute function public.trg_att_ins();
create trigger log_att_upd after update on public.attendance referencing old table as old_rows new table as new_rows for each statement execute function public.trg_att_upd();
create trigger log_att_del after delete on public.attendance referencing old table as old_rows for each statement execute function public.trg_att_del();
create trigger log_settings_upd after update on public.settings for each row execute function public.trg_settings_upd();

-- ---------- Master password check (session token, brute-force lock) --

create or replace function public.master_unlock(p_password text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare a public.master_attempts; ok boolean; t uuid;
begin
  if auth.uid() is null then return jsonb_build_object('ok', false, 'error', 'not_signed_in'); end if;
  insert into public.master_attempts (user_id) values (auth.uid()) on conflict do nothing;
  select * into a from public.master_attempts where user_id = auth.uid() for update;
  if a.locked_until is not null and a.locked_until > now() then
    return jsonb_build_object('ok', false, 'error', 'too_many', 'retry_after', ceil(extract(epoch from a.locked_until - now()))::int);
  end if;
  select (pw_hash = extensions.crypt(coalesce(p_password, ''), pw_hash)) into ok from public.master_config where id;
  if coalesce(ok, false) then
    update public.master_attempts set fails = 0, locked_until = null where user_id = auth.uid();
    delete from public.master_sessions where expires_at < now();
    insert into public.master_sessions (user_id, expires_at) values (auth.uid(), now() + interval '2 hours') returning token into t;
    return jsonb_build_object('ok', true, 'token', t);
  end if;
  update public.master_attempts
     set fails = case when fails + 1 >= 5 then 0 else fails + 1 end,
         locked_until = case when fails + 1 >= 5 then now() + interval '5 minutes' else null end
   where user_id = auth.uid();
  return jsonb_build_object('ok', false, 'error', 'wrong_password');
end $$;

create or replace function public.master_lock(p_token uuid) returns void
language sql security definer set search_path = public as $$
  delete from public.master_sessions where token = p_token and user_id = auth.uid()
$$;

create or replace function public._master_check(p_token uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not exists (
    select 1 from public.master_sessions where token = p_token and user_id = auth.uid() and expires_at > now()
  ) then
    raise exception 'master_locked' using errcode = '28000';
  end if;
  perform set_config('app.by_master', '1', true);   -- marks log lines written during this call as "by master"
end $$;
revoke all on function public._master_check(uuid) from public, anon, authenticated;

-- ---------- Master functions -----------------------------------------

create or replace function public.master_accounts(p_token uuid) returns jsonb
language plpgsql security definer set search_path = public, auth as $$
begin
  perform public._master_check(p_token);
  return coalesce((
    select jsonb_agg(to_jsonb(x) order by x.created_at desc)
    from (
      select u.id, u.email, u.created_at, u.last_sign_in_at, u.email_confirmed_at,
             coalesce(s.frozen, false) as frozen, s.frozen_at,
             (select count(*) from public.students st where st.user_id = u.id and st.active) as students,
             (select count(*) from public.attendance a where a.user_id = u.id) as records,
             (select max(l.created_at) from public.activity_log l where l.user_id = u.id) as last_activity,
             (select se.institution_name from public.settings se where se.user_id = u.id) as institution
      from auth.users u left join public.account_status s on s.user_id = u.id
    ) x
  ), '[]'::jsonb);
end $$;

create or replace function public.master_set_frozen(p_token uuid, p_uid uuid, p_frozen boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform public._master_check(p_token);
  if p_uid = auth.uid() then raise exception 'You cannot freeze your own account.'; end if;
  if not exists (select 1 from auth.users where id = p_uid) then raise exception 'Account not found.'; end if;
  insert into public.account_status (user_id, frozen, frozen_at, updated_at)
  values (p_uid, p_frozen, case when p_frozen then now() end, now())
  on conflict (user_id) do update set frozen = excluded.frozen, frozen_at = excluded.frozen_at, updated_at = now();
  perform public._log(p_uid, case when p_frozen then 'account_frozen' else 'account_unfrozen' end,
                      case when p_frozen then 'Account frozen from Master Control' else 'Account unfrozen from Master Control' end);
  return jsonb_build_object('ok', true, 'frozen', p_frozen);
end $$;

create or replace function public.master_activity(p_token uuid, p_uid uuid default null, p_limit int default 200) returns jsonb
language plpgsql security definer set search_path = public, auth as $$
begin
  perform public._master_check(p_token);
  return coalesce((
    select jsonb_agg(to_jsonb(x) order by x.created_at desc, x.id desc)
    from (
      select l.id, l.user_id, u.email, l.action, l.detail, l.by_master, l.created_at
      from public.activity_log l left join auth.users u on u.id = l.user_id
      where p_uid is null or l.user_id = p_uid
      order by l.created_at desc, l.id desc
      limit least(greatest(coalesce(p_limit, 200), 1), 500)
    ) x
  ), '[]'::jsonb);
end $$;

create or replace function public.master_account(p_token uuid, p_uid uuid) returns jsonb
language plpgsql security definer set search_path = public, auth as $$
declare u record; res jsonb;
begin
  perform public._master_check(p_token);
  select au.id, au.email, au.created_at, au.last_sign_in_at, au.email_confirmed_at, coalesce(s.frozen, false) as frozen
    into u from auth.users au left join public.account_status s on s.user_id = au.id where au.id = p_uid;
  if not found then raise exception 'Account not found.'; end if;
  res := jsonb_build_object(
    'user', to_jsonb(u),
    'settings', (select to_jsonb(se) from public.settings se where se.user_id = p_uid),
    'students', coalesce((select jsonb_agg(to_jsonb(st) order by st.created_at) from public.students st where st.user_id = p_uid), '[]'::jsonb)
  );
  return res;
end $$;

create or replace function public.master_attendance(p_token uuid, p_uid uuid, p_date date) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform public._master_check(p_token);
  return jsonb_build_object(
    'rows', coalesce((select jsonb_agg(jsonb_build_object('student_id', a.student_id, 'status', a.status)) from public.attendance a where a.user_id = p_uid and a.date = p_date), '[]'::jsonb),
    'dates', coalesce((select jsonb_agg(d order by d desc) from (select distinct date as d from public.attendance where user_id = p_uid order by d desc limit 60) q), '[]'::jsonb)
  );
end $$;

create or replace function public.master_save_student(p_token uuid, p_uid uuid, p_id uuid, p_name text, p_father text, p_roll text, p_class text, p_active boolean default true) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r public.students;
begin
  perform public._master_check(p_token);
  if not exists (select 1 from auth.users where id = p_uid) then raise exception 'Account not found.'; end if;
  if p_id is null then
    insert into public.students (user_id, name, father_name, roll_no, class_name)
    values (p_uid, trim(p_name), trim(coalesce(p_father, '')), trim(p_roll), trim(coalesce(p_class, '')))
    returning * into r;
  else
    update public.students
       set name = trim(p_name), father_name = trim(coalesce(p_father, '')), roll_no = trim(p_roll), class_name = trim(coalesce(p_class, '')),
           active = coalesce(p_active, active),
           removed_at = case when coalesce(p_active, active) then null else coalesce(removed_at, now()) end
     where id = p_id and user_id = p_uid
    returning * into r;
    if not found then raise exception 'Student not found.'; end if;
  end if;
  return to_jsonb(r);
end $$;

create or replace function public.master_set_attendance(p_token uuid, p_uid uuid, p_student uuid, p_date date, p_status text) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform public._master_check(p_token);
  if not exists (select 1 from public.students where id = p_student and user_id = p_uid) then raise exception 'Student not found.'; end if;
  if p_status is null or p_status = '' then
    delete from public.attendance where student_id = p_student and date = p_date and user_id = p_uid;
  else
    insert into public.attendance (user_id, student_id, date, status) values (p_uid, p_student, p_date, p_status)
    on conflict (student_id, date) do update set status = excluded.status, updated_at = now();
  end if;
  return jsonb_build_object('ok', true);
end $$;

drop function if exists public.master_save_settings(uuid, uuid, text, text, boolean);
create or replace function public.master_save_settings(p_token uuid, p_uid uuid, p_inst text, p_class text, p_leave boolean, p_id_field text default 'gr') returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform public._master_check(p_token);
  if not exists (select 1 from auth.users where id = p_uid) then raise exception 'Account not found.'; end if;
  insert into public.settings (user_id, institution_name, default_class, leave_counts_present, id_field)
  values (p_uid, trim(p_inst), trim(coalesce(p_class, '')), coalesce(p_leave, true), case when p_id_field in ('roll','gr','serial') then p_id_field else 'gr' end)
  on conflict (user_id) do update set institution_name = excluded.institution_name, default_class = excluded.default_class, leave_counts_present = excluded.leave_counts_present, id_field = excluded.id_field;
  return jsonb_build_object('ok', true);
end $$;

-- only signed-in users may call the master functions (and every one of them still needs the unlocked token)
do $$
declare f text;
begin
  foreach f in array array[
    'master_unlock(text)', 'master_lock(uuid)', 'master_accounts(uuid)', 'master_set_frozen(uuid,uuid,boolean)',
    'master_activity(uuid,uuid,int)', 'master_account(uuid,uuid)', 'master_attendance(uuid,uuid,date)',
    'master_save_student(uuid,uuid,uuid,text,text,text,text,boolean)', 'master_set_attendance(uuid,uuid,uuid,date,text)',
    'master_save_settings(uuid,uuid,text,text,boolean,text)'
  ] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

-- ---------- Realtime: a freeze/unfreeze reaches the user at once ------

do $$
begin
  begin
    alter publication supabase_realtime add table public.account_status;
  exception when duplicate_object then null;
  end;
end $$;

-- ---------- "Enter account": full data of one account + bulk edits ----

create or replace function public.master_account_full(p_token uuid, p_uid uuid) returns jsonb
language plpgsql security definer set search_path = public, auth as $$
begin
  perform public._master_check(p_token);
  if not exists (select 1 from auth.users where id = p_uid) then raise exception 'Account not found.'; end if;
  return jsonb_build_object(
    'settings', (select to_jsonb(se) from public.settings se where se.user_id = p_uid),
    'students', coalesce((select jsonb_agg(to_jsonb(st) order by st.created_at) from public.students st where st.user_id = p_uid), '[]'::jsonb),
    'attendance', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'user_id', a.user_id, 'student_id', a.student_id, 'date', a.date, 'status', a.status) order by a.date) from public.attendance a where a.user_id = p_uid), '[]'::jsonb)
  );
end $$;

create or replace function public.master_save_attendance_day(p_token uuid, p_uid uuid, p_date date, p_rows jsonb, p_del jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform public._master_check(p_token);
  insert into public.attendance (user_id, student_id, date, status)
  select p_uid, (r->>'student_id')::uuid, p_date, r->>'status'
  from jsonb_array_elements(coalesce(p_rows, '[]'::jsonb)) r
  where exists (select 1 from public.students s where s.id = (r->>'student_id')::uuid and s.user_id = p_uid)
  on conflict (student_id, date) do update set status = excluded.status, updated_at = now();
  delete from public.attendance
   where user_id = p_uid and date = p_date
     and student_id in (select x::uuid from jsonb_array_elements_text(coalesce(p_del, '[]'::jsonb)) x);
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.master_delete_day(p_token uuid, p_uid uuid, p_date date) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform public._master_check(p_token);
  delete from public.attendance where user_id = p_uid and date = p_date;
  return jsonb_build_object('ok', true);
end $$;

do $$
declare f text;
begin
  foreach f in array array['master_account_full(uuid,uuid)', 'master_save_attendance_day(uuid,uuid,date,jsonb,jsonb)', 'master_delete_day(uuid,uuid,date)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

-- ---------- Change an account's email / password from Master Control ----
-- Works for any account, frozen or not. Pass '' for what should stay unchanged.
-- A NEW EMAIL is marked unverified and the account is signed out everywhere: it can only sign in again
-- after entering the 6-digit OTP code sent to that email (the sign-in screen offers it).
-- A new password signs the account out on all devices. The password is never logged.

create or replace function public.master_set_credentials(p_token uuid, p_uid uuid, p_email text, p_password text) returns jsonb
language plpgsql security definer set search_path = public, auth, extensions as $$
declare e text := lower(trim(coalesce(p_email, ''))); old_email text; changed boolean := false;
begin
  perform public._master_check(p_token);
  select email into old_email from auth.users where id = p_uid;
  if not found then raise exception 'Account not found.'; end if;

  if e <> '' and e <> lower(coalesce(old_email, '')) then
    if e !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then raise exception 'Enter a valid email address.'; end if;
    if exists (select 1 from auth.users where lower(email) = e and id <> p_uid) then raise exception 'That email is already used by another account.'; end if;
    update auth.users
       set email = e, email_confirmed_at = null,   -- must be verified with an OTP code before it can sign in
           email_change = '', email_change_token_new = '', email_change_token_current = '',
           updated_at = now()
     where id = p_uid;
    update auth.identities set identity_data = identity_data || jsonb_build_object('email', e), updated_at = now()
     where user_id = p_uid and provider = 'email';
    if p_uid <> auth.uid() then delete from auth.sessions where user_id = p_uid; end if;
    perform public._log(p_uid, 'account_email_changed', coalesce(old_email, '—') || ' → ' || e || ' (waiting for OTP verification)');
    changed := true;
  end if;

  if coalesce(p_password, '') <> '' then
    if length(p_password) < 6 then raise exception 'Password must be at least 6 characters.'; end if;
    update auth.users set encrypted_password = extensions.crypt(p_password, extensions.gen_salt('bf')), updated_at = now() where id = p_uid;
    if p_uid <> auth.uid() then delete from auth.sessions where user_id = p_uid; end if;
    perform public._log(p_uid, 'account_password_changed', 'Password changed from Master Control');
    changed := true;
  end if;

  if not changed then raise exception 'Nothing to change.'; end if;
  return jsonb_build_object('ok', true);
end $$;

revoke all on function public.master_set_credentials(uuid, uuid, text, text) from public, anon;
grant execute on function public.master_set_credentials(uuid, uuid, text, text) to authenticated;


-- ---------- Logout of all devices for an account / mark an email verified --

create or replace function public.master_logout_user(p_token uuid, p_uid uuid) returns jsonb
language plpgsql security definer set search_path = public, auth as $$
declare n int;
begin
  perform public._master_check(p_token);
  if p_uid = auth.uid() then raise exception 'Use Logout of all devices at the top for your own account.'; end if;
  if not exists (select 1 from auth.users where id = p_uid) then raise exception 'Account not found.'; end if;
  delete from auth.sessions where user_id = p_uid;
  get diagnostics n = row_count;
  perform public._log(p_uid, 'account_logged_out', 'Signed out of all devices from Master Control');
  return jsonb_build_object('ok', true, 'sessions', n);
end $$;

-- fallback if the OTP email cannot be delivered: master confirms the email by hand
create or replace function public.master_confirm_email(p_token uuid, p_uid uuid) returns jsonb
language plpgsql security definer set search_path = public, auth as $$
begin
  perform public._master_check(p_token);
  update auth.users set email_confirmed_at = coalesce(email_confirmed_at, now()), updated_at = now() where id = p_uid;
  if not found then raise exception 'Account not found.'; end if;
  perform public._log(p_uid, 'account_email_verified', 'Email marked verified from Master Control');
  return jsonb_build_object('ok', true);
end $$;

do $$
declare f text;
begin
  foreach f in array array['master_logout_user(uuid,uuid)', 'master_confirm_email(uuid,uuid)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
