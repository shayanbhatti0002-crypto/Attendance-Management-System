-- =====================================================================
-- Migration: save off days (Saturday / Sunday / government holidays) in the database
-- Run ONCE in Supabase > SQL Editor, then deploy the new app files.
-- Safe to run again; no data is deleted.
-- =====================================================================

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
