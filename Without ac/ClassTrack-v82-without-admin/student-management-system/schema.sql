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
