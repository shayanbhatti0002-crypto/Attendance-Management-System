-- ===================== Delete removed students forever (Settings + Admin Control Panel) =====================
-- Permanently deletes students that are already in "Removed students", together with ALL of their
-- attendance (attendance.student_id is ON DELETE CASCADE), so the storage is really freed. Cannot be undone.
-- Normal accounts do this directly (RLS already allows deleting their own rows); this function is for the
-- Admin Control Panel (works on any account). Run once in the Supabase SQL Editor (after migration_master.sql).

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
