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
