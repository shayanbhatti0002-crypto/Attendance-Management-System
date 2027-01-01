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
