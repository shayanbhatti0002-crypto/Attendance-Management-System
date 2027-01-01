-- Supabase > SQL Editor mein chalao. Har table ka rowsecurity = true hona chahiye
-- aur har table ki 3-4 policies dikhni chahiye.
select tablename, rowsecurity from pg_tables
where schemaname = 'public' and tablename in ('students','attendance','settings');

select tablename, policyname, cmd from pg_policies
where schemaname = 'public' order by tablename, cmd;

-- Agar rowsecurity = false ya policies kam hain: pori schema.sql dobara chalao
-- (safe hai, dobara chalane se data delete nahi hota), phir ye chalao:
alter table public.students   force row level security;
alter table public.attendance force row level security;
alter table public.settings   force row level security;
