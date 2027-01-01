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
