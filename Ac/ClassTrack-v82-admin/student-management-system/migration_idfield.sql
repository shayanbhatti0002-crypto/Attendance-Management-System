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
