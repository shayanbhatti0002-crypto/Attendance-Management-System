-- ===================== Delete account permanently (Master Control) =====================
-- Removes the account and ALL of its data from the database: students, attendance, settings,
-- frozen status, activity log, sessions and the login itself. This cannot be undone.
-- Run once in the Supabase SQL Editor (after migration_master.sql).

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
