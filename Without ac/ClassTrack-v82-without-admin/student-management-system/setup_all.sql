-- ===================== schema.sql =====================
-- =====================================================================
-- ClassTrack – Student Management System : Supabase / PostgreSQL schema
-- Run this whole file once in: Supabase Dashboard > SQL Editor > New query
-- =====================================================================

-- ---------- Tables ---------------------------------------------------

create table if not exists public.students (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name        text not null check (char_length(trim(name)) between 2 and 80),
  father_name text not null default '' check (char_length(father_name) <= 80),
  roll_no     text not null check (char_length(trim(roll_no)) between 1 and 20),
  class_name  text not null default '' check (char_length(class_name) <= 100),
  active      boolean not null default true,      -- false = removed (soft delete, history kept)
  removed_at  timestamptz,
  created_at  timestamptz not null default now()
);

-- Roll numbers must be unique among ACTIVE students of one account (case-insensitive).
create unique index if not exists students_roll_unique
  on public.students (user_id, lower(roll_no)) where active;
create index if not exists students_user_idx on public.students (user_id);

create table if not exists public.attendance (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  student_id  uuid not null references public.students(id) on delete cascade,
  date        date not null,
  status      text not null check (status in ('present','absent','leave')),
  updated_at  timestamptz not null default now(),
  -- one record per student per day
  constraint attendance_student_date_unique unique (student_id, date)
);
create index if not exists attendance_user_date_idx on public.attendance (user_id, date);
create index if not exists attendance_student_idx   on public.attendance (student_id);

create table if not exists public.settings (
  user_id              uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  institution_name     text not null default 'My Institution' check (char_length(institution_name) <= 120),
  default_class        text not null default '' check (char_length(default_class) <= 40),
  leave_counts_present  boolean not null default true,
  id_field             text not null default 'gr' check (id_field in ('roll','gr','serial'))  -- what the student number means: GR no., roll no. or serial no.
);
alter table public.settings add column if not exists id_field text not null default 'gr' check (id_field in ('roll','gr','serial'));

-- ---------- Row Level Security (each user sees only their own data) ---

alter table public.students   enable row level security;
alter table public.attendance enable row level security;
alter table public.settings   enable row level security;

drop policy if exists students_select on public.students;
drop policy if exists students_insert on public.students;
drop policy if exists students_update on public.students;
drop policy if exists students_delete on public.students;
create policy students_select on public.students for select to authenticated using (user_id = auth.uid());
create policy students_insert on public.students for insert to authenticated with check (user_id = auth.uid());
create policy students_update on public.students for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy students_delete on public.students for delete to authenticated using (user_id = auth.uid());

drop policy if exists attendance_select on public.attendance;
drop policy if exists attendance_insert on public.attendance;
drop policy if exists attendance_update on public.attendance;
drop policy if exists attendance_delete on public.attendance;
create policy attendance_select on public.attendance for select to authenticated using (user_id = auth.uid());
create policy attendance_insert on public.attendance for insert to authenticated
  with check (user_id = auth.uid()
    and exists (select 1 from public.students s where s.id = student_id and s.user_id = auth.uid()));
create policy attendance_update on public.attendance for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid()
    and exists (select 1 from public.students s where s.id = student_id and s.user_id = auth.uid()));
create policy attendance_delete on public.attendance for delete to authenticated using (user_id = auth.uid());

drop policy if exists settings_select on public.settings;
drop policy if exists settings_insert on public.settings;
drop policy if exists settings_update on public.settings;
create policy settings_select on public.settings for select to authenticated using (user_id = auth.uid());
create policy settings_insert on public.settings for insert to authenticated with check (user_id = auth.uid());
create policy settings_update on public.settings for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Anonymous (not logged in) visitors get no access at all.
revoke all on public.students, public.attendance, public.settings from anon;
grant usage on schema public to authenticated;
grant select, insert, update, delete on public.students, public.attendance, public.settings to authenticated;

-- ---------- Realtime -------------------------------------------------

do $$
declare t text;
begin
  foreach t in array array['students','attendance','settings'] loop
    begin
      execute format('alter publication supabase_realtime add table public.%I', t);
    exception when duplicate_object then null;
    end;
  end loop;
end $$;

-- ===================== migration_father.sql =====================
-- =====================================================================
-- Migration: add "father name" to students and allow longer class names.
-- For databases that already ran schema.sql.
-- Run ONCE in Supabase > SQL Editor BEFORE using the new app files.
-- (Fresh installs do not need this: schema.sql already has it.)
-- =====================================================================

alter table public.students
  add column if not exists father_name text not null default '';

alter table public.students drop constraint if exists students_father_name_check;
alter table public.students
  add constraint students_father_name_check check (char_length(father_name) <= 80);

-- class name: allow up to 100 characters (was 40)
do $$
declare c record;
begin
  for c in
    select conname from pg_constraint
    where conrelid = 'public.students'::regclass and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%class_name%'
  loop
    execute format('alter table public.students drop constraint %I', c.conname);
  end loop;
end $$;

alter table public.students
  add constraint students_class_name_check check (char_length(class_name) <= 100);

-- ===================== migration_idfield.sql =====================
-- =====================================================================
-- Migration: "Student number type" setting (GR no. / Roll no. / Serial no.)
-- For databases that already ran schema.sql / migration_master.sql.
-- Run ONCE in Supabase > SQL Editor, then deploy the new app files.
-- Safe to run again; no student or attendance data is touched.
-- (The number itself stays in students.roll_no, only its label changes.)
-- =====================================================================

alter table public.settings
  add column if not exists id_field text not null default 'gr' check (id_field in ('roll','gr','serial'));

create or replace function public.trg_settings_upd() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (old.institution_name, old.default_class, old.leave_counts_present, old.id_field) is distinct from (new.institution_name, new.default_class, new.leave_counts_present, new.id_field) then
    perform public._log(new.user_id, 'settings_changed', 'Institution: ' || new.institution_name || ' · Default class: ' || coalesce(nullif(new.default_class, ''), '—') || ' · Leave counts as attended: ' || case when new.leave_counts_present then 'yes' else 'no' end || ' · Student number: ' || new.id_field);
  end if;
  return null;
end $$;

revoke all on function public.trg_settings_upd() from public, anon, authenticated;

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

revoke all on function public.master_save_settings(uuid, uuid, text, text, boolean, text) from public, anon;
grant execute on function public.master_save_settings(uuid, uuid, text, text, boolean, text) to authenticated;

-- ===================== migration_leave.sql =====================
-- =====================================================================
-- Migration: replace the "Late" status with "Leave"
-- For databases that already ran the old schema.sql.
-- Run ONCE in Supabase > SQL Editor, then deploy the new app files.
-- (Fresh installs do not need this: schema.sql already uses "leave".)
-- =====================================================================

do $$
declare c record;
begin
  -- drop the old status check, whatever it is named
  for c in
    select conname from pg_constraint
    where conrelid = 'public.attendance'::regclass and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%status%'
  loop
    execute format('alter table public.attendance drop constraint %I', c.conname);
  end loop;
end $$;

update public.attendance set status = 'leave' where status = 'late';

alter table public.attendance
  add constraint attendance_status_check check (status in ('present','absent','leave'));

do $$
begin
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'settings' and column_name = 'late_counts_present') then
    alter table public.settings rename column late_counts_present to leave_counts_present;
  end if;
end $$;

-- ===================== migration_master.sql =====================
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

-- ===================== fix_grants.sql =====================
-- Fix: "permission denied for table students / attendance".
-- New Supabase projects no longer give logged-in users table access automatically.
-- Run once in SQL Editor. Safe to re-run. Row Level Security still limits every user to their own rows.
grant usage on schema public to authenticated;
grant select, insert, update, delete on public.students, public.attendance, public.settings to authenticated;
do $$ begin
  if to_regclass('public.account_status') is not null then
    execute 'grant select on public.account_status to authenticated';
  end if;
end $$;



-- ===================== migration_delete.sql =====================
create or replace function public.master_delete_account(p_token uuid, p_uid uuid) returns jsonb
language plpgsql security definer set search_path = public, auth as $$
declare old_email text;
begin
  perform public._master_check(p_token);
  if p_uid = auth.uid() then raise exception 'You cannot delete your own account here.'; end if;
  select email into old_email from auth.users where id = p_uid;
  if not found then raise exception 'Account not found.'; end if;

  delete from public.attendance      where user_id = p_uid;
  delete from public.students        where user_id = p_uid;
  delete from public.settings        where user_id = p_uid;
  delete from public.account_status  where user_id = p_uid;
  delete from public.activity_log    where user_id = p_uid;
  delete from public.master_sessions where user_id = p_uid;
  delete from public.master_attempts where user_id = p_uid;
  delete from auth.sessions          where user_id = p_uid;
  delete from auth.identities        where user_id = p_uid;
  delete from auth.users             where id = p_uid;   -- cascades whatever is left

  -- one line under the master's own account so there is a trace of who removed what
  perform public._log(auth.uid(), 'account_deleted', 'Permanently deleted account ' || coalesce(old_email, '—'));
  return jsonb_build_object('ok', true);
end $$;

revoke all on function public.master_delete_account(uuid, uuid) from public, anon;
grant execute on function public.master_delete_account(uuid, uuid) to authenticated;

-- ===================== migration_offdays.sql =====================
alter table public.settings add column if not exists off_days jsonb;

drop function if exists public.master_save_settings(uuid, uuid, text, text, boolean, text);
create or replace function public.master_save_settings(p_token uuid, p_uid uuid, p_inst text, p_class text, p_leave boolean, p_id_field text default 'gr', p_off jsonb default null) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform public._master_check(p_token);
  if not exists (select 1 from auth.users where id = p_uid) then raise exception 'Account not found.'; end if;
  insert into public.settings (user_id, institution_name, default_class, leave_counts_present, id_field, off_days)
  values (p_uid, trim(p_inst), trim(coalesce(p_class, '')), coalesce(p_leave, true), case when p_id_field in ('roll','gr','serial') then p_id_field else 'gr' end, p_off)
  on conflict (user_id) do update set institution_name = excluded.institution_name, default_class = excluded.default_class, leave_counts_present = excluded.leave_counts_present, id_field = excluded.id_field, off_days = coalesce(excluded.off_days, public.settings.off_days);
  return jsonb_build_object('ok', true);
end $$;

revoke all on function public.master_save_settings(uuid, uuid, text, text, boolean, text, jsonb) from public, anon;
grant execute on function public.master_save_settings(uuid, uuid, text, text, boolean, text, jsonb) to authenticated;

-- ===================== migration_purge.sql =====================
create or replace function public.master_delete_students(p_token uuid, p_uid uuid, p_ids uuid[]) returns jsonb
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  perform public._master_check(p_token);
  delete from public.attendance where user_id = p_uid and student_id in (select id from public.students where user_id = p_uid and not active and id = any(p_ids));
  delete from public.students   where user_id = p_uid and not active and id = any(p_ids);   -- trigger writes the "students_deleted" activity line
  get diagnostics n = row_count;
  return jsonb_build_object('ok', true, 'deleted', n);
end $$;

revoke all on function public.master_delete_students(uuid, uuid, uuid[]) from public, anon;
grant execute on function public.master_delete_students(uuid, uuid, uuid[]) to authenticated;

-- ====== Session Control Panel access (migration_session.sql) ======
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
