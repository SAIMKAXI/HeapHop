-- Security clean-up after the classroom governance release.
--
--  1. Remove the single-classroom RPCs and helpers that the multi-classroom release replaced.
--  2. Stop accepting .txt materials and delete the ones already uploaded.
--  3. Two-factor recovery: one-time recovery codes for the admin, and an admin reset for teachers.
--  4. Supabase security lints: RPCs that run as their owner (SECURITY DEFINER) now live in the
--     unexposed private schema; public keeps thin SECURITY INVOKER wrappers with the same names,
--     arguments and results, so the app and Edge Functions call them exactly as before.

-- ---------------------------------------------------------------------------------------------
-- 1. Superseded functions
-- ---------------------------------------------------------------------------------------------

drop function if exists public.teacher_classroom_invite_code();
drop function if exists public.rotate_teacher_classroom_invite_code();
drop function if exists public.teacher_classroom_roster();
drop function if exists private.student_in_teacher_classroom(uuid);
drop function if exists private.student_can_read_teacher_materials(uuid);

-- ---------------------------------------------------------------------------------------------
-- 2. No more .txt materials
-- ---------------------------------------------------------------------------------------------

-- Existing .txt rows go first (their classroom shares cascade, and the audit trigger records each).
delete from public.teacher_materials where file_extension = 'txt';

-- Their stored objects. Newer Supabase Storage versions refuse direct SQL deletes unless this
-- setting is on; if the project still refuses, the rollout notes say how to remove them by hand.
do $$
begin
  perform set_config('storage.allow_delete_query', 'true', true);
  delete from storage.objects where bucket_id = 'teacher-materials' and name ~* '\.txt$';
exception when others then
  raise notice 'Stored .txt objects could not be removed here (%); delete them in Storage.', sqlerrm;
end;
$$;

alter table public.teacher_materials drop constraint if exists teacher_materials_file_extension_check;
alter table public.teacher_materials add constraint teacher_materials_file_extension_check
  check (file_extension in ('pdf', 'docx', 'cpp', 'cc', 'cxx', 'h', 'hpp'));
alter table public.teacher_materials drop constraint if exists teacher_materials_check;
alter table public.teacher_materials add constraint teacher_materials_check check (
  (file_extension = 'pdf' and mime_type = 'application/pdf')
  or (file_extension = 'docx' and mime_type = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document')
  or (file_extension in ('cpp', 'cc', 'cxx', 'h', 'hpp') and mime_type = 'text/plain'));

drop policy if exists "teachers upload own classroom materials" on storage.objects;
create policy "teachers upload own classroom materials"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'teacher-materials'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and name ~* '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(pdf|docx|cpp|cc|cxx|h|hpp)$'
    and (select private.teacher_password_ready())
    and exists (select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.role = 'teacher'::public.app_role and not p.disabled));

-- ---------------------------------------------------------------------------------------------
-- 3. Two-factor recovery
-- ---------------------------------------------------------------------------------------------

-- Only SHA-256 hashes are kept. A code is shown once, when it is created.
create table if not exists private.mfa_recovery_codes (
  user_id uuid not null references auth.users (id) on delete cascade,
  code_hash text not null check (code_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now(),
  primary key (user_id, code_hash)
);
create table if not exists private.mfa_recovery_failures (
  user_id uuid not null references auth.users (id) on delete cascade,
  failed_at timestamptz not null default now()
);
create index if not exists mfa_recovery_failures_user_idx on private.mfa_recovery_failures (user_id, failed_at);
revoke all on private.mfa_recovery_codes, private.mfa_recovery_failures from public, anon, authenticated;

create or replace function private.recovery_code_hash(p_code text)
returns text
language sql
immutable
set search_path = ''
as $$
  select encode(sha256(convert_to(upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g')), 'UTF8')), 'hex');
$$;
revoke all on function private.recovery_code_hash(text) from public, anon, authenticated;

-- The admin, in a two-factor session, replaces their recovery codes with ten new ones.
create or replace function public.replace_mfa_recovery_codes(p_codes text[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  code text;
begin
  if not (select private.is_admin()) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if coalesce(array_length(p_codes, 1), 0) <> 10 then
    raise exception 'Ten recovery codes are required' using errcode = '22023';
  end if;
  foreach code in array p_codes loop
    if code !~ '^[A-HJ-NP-Z2-9]{10}$' then
      raise exception 'Recovery codes must be ten letters and digits' using errcode = '22023';
    end if;
  end loop;
  delete from private.mfa_recovery_codes where user_id = uid;
  insert into private.mfa_recovery_codes (user_id, code_hash)
  select distinct uid, private.recovery_code_hash(c) from unnest(p_codes) as c;
  perform private.write_audit('mfa.recovery_codes_created', 'user', uid, '{}'::jsonb);
end;
$$;

create or replace function public.mfa_recovery_codes_left()
returns integer
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (select private.is_admin()) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  return (select count(*)::integer from private.mfa_recovery_codes where user_id = (select auth.uid()));
end;
$$;

-- The admin has signed in with their password but lost their authenticator. A correct, unused
-- recovery code removes the old authenticator and every other session; the app then makes them
-- set up a new authenticator before anything else. Wrong codes are limited to five an hour.
create or replace function public.use_mfa_recovery_code(p_code text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  session_id text := (select auth.jwt() ->> 'session_id');
  found_hash text;
begin
  if uid is null or not exists (
    select 1 from public.profiles p
    where p.id = uid and p.role = 'admin'::public.app_role and not p.disabled
  ) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if (select count(*) from private.mfa_recovery_failures f
      where f.user_id = uid and f.failed_at > now() - interval '1 hour') >= 5 then
    raise exception 'Too many attempts' using errcode = '54000';
  end if;
  delete from private.mfa_recovery_codes c
  where c.user_id = uid and c.code_hash = private.recovery_code_hash(p_code)
  returning c.code_hash into found_hash;
  if found_hash is null then
    insert into private.mfa_recovery_failures (user_id) values (uid);
    delete from private.mfa_recovery_failures where failed_at < now() - interval '1 day';
    return false;
  end if;
  -- The remaining codes are replaced when the new authenticator is confirmed.
  delete from private.mfa_recovery_codes where user_id = uid;
  delete from private.mfa_recovery_failures where user_id = uid;
  delete from auth.mfa_factors where user_id = uid;
  delete from auth.sessions where user_id = uid and id::text is distinct from session_id;
  perform private.write_audit('mfa.recovery_code_used', 'user', uid, '{}'::jsonb);
  return true;
end;
$$;

-- The admin resets a teacher who lost their authenticator. The teacher is signed out everywhere
-- and must set up a new authenticator at their next sign-in. The app asks the admin for a fresh
-- two-factor code before calling this.
create or replace function public.admin_reset_teacher_mfa(p_teacher uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not (select private.is_admin()) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if not exists (select 1 from public.profiles p where p.id = p_teacher and p.role = 'teacher'::public.app_role) then
    raise exception 'Teacher not found' using errcode = 'P0002';
  end if;
  delete from auth.mfa_factors where user_id = p_teacher;
  delete from auth.sessions where user_id = p_teacher;
  perform private.write_audit('teacher.mfa_reset', 'user', p_teacher, '{}'::jsonb);
end;
$$;

revoke all on function public.replace_mfa_recovery_codes(text[]) from public, anon;
revoke all on function public.mfa_recovery_codes_left() from public, anon;
revoke all on function public.use_mfa_recovery_code(text) from public, anon;
revoke all on function public.admin_reset_teacher_mfa(uuid) from public, anon;
grant execute on function public.replace_mfa_recovery_codes(text[]) to authenticated;
grant execute on function public.mfa_recovery_codes_left() to authenticated;
grant execute on function public.use_mfa_recovery_code(text) to authenticated;
grant execute on function public.admin_reset_teacher_mfa(uuid) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- 4. Owner-privileged RPCs move out of the exposed schema
-- ---------------------------------------------------------------------------------------------

-- ---------------------------------------------------------------------------------------------
-- 4. Owner-privileged RPCs move out of the exposed schema
-- ---------------------------------------------------------------------------------------------
-- Each function below keeps its body and privileges but is renamed private.rpc_<name>. The public
-- name becomes a SECURITY INVOKER wrapper with the same arguments and result, so callers are
-- unchanged. (Written out one by one: migrations never build SQL from strings.)

grant usage on schema private to service_role;

alter function public.admin_add_university(spelling text, name text) rename to rpc_admin_add_university;
alter function public.rpc_admin_add_university(spelling text, name text) set schema private;
revoke all on function private.rpc_admin_add_university(spelling text, name text) from public, anon;
grant execute on function private.rpc_admin_add_university(spelling text, name text) to authenticated, service_role;
create function public.admin_add_university(spelling text, name text)
returns integer
language sql volatile security invoker set search_path = ''
as $$ select private.rpc_admin_add_university($1, $2) $$;
revoke all on function public.admin_add_university(spelling text, name text) from public, anon;
grant execute on function public.admin_add_university(spelling text, name text) to authenticated, service_role;

alter function public.admin_audit_log(p_before timestamp with time zone, p_limit integer) rename to rpc_admin_audit_log;
alter function public.rpc_admin_audit_log(p_before timestamp with time zone, p_limit integer) set schema private;
revoke all on function private.rpc_admin_audit_log(p_before timestamp with time zone, p_limit integer) from public, anon;
grant execute on function private.rpc_admin_audit_log(p_before timestamp with time zone, p_limit integer) to authenticated, service_role;
create function public.admin_audit_log(p_before timestamp with time zone, p_limit integer)
returns TABLE(id bigint, occurred_at timestamp with time zone, actor_id uuid, actor_name text, actor_email text, actor_role text, action text, target_type text, target_id uuid, target_label text, details jsonb)
language sql stable security invoker set search_path = ''
as $$ select * from private.rpc_admin_audit_log($1, $2) $$;
revoke all on function public.admin_audit_log(p_before timestamp with time zone, p_limit integer) from public, anon;
grant execute on function public.admin_audit_log(p_before timestamp with time zone, p_limit integer) to authenticated, service_role;

alter function public.admin_delete_user(target uuid) rename to rpc_admin_delete_user;
alter function public.rpc_admin_delete_user(target uuid) set schema private;
revoke all on function private.rpc_admin_delete_user(target uuid) from public, anon;
grant execute on function private.rpc_admin_delete_user(target uuid) to authenticated, service_role;
create function public.admin_delete_user(target uuid)
returns void
language sql volatile security invoker set search_path = ''
as $$ select private.rpc_admin_delete_user($1) $$;
revoke all on function public.admin_delete_user(target uuid) from public, anon;
grant execute on function public.admin_delete_user(target uuid) to authenticated, service_role;

alter function public.admin_merge_university(spelling text, target integer) rename to rpc_admin_merge_university;
alter function public.rpc_admin_merge_university(spelling text, target integer) set schema private;
revoke all on function private.rpc_admin_merge_university(spelling text, target integer) from public, anon;
grant execute on function private.rpc_admin_merge_university(spelling text, target integer) to authenticated, service_role;
create function public.admin_merge_university(spelling text, target integer)
returns void
language sql volatile security invoker set search_path = ''
as $$ select private.rpc_admin_merge_university($1, $2) $$;
revoke all on function public.admin_merge_university(spelling text, target integer) from public, anon;
grant execute on function public.admin_merge_university(spelling text, target integer) to authenticated, service_role;

alter function public.admin_reset_teacher_mfa(p_teacher uuid) rename to rpc_admin_reset_teacher_mfa;
alter function public.rpc_admin_reset_teacher_mfa(p_teacher uuid) set schema private;
revoke all on function private.rpc_admin_reset_teacher_mfa(p_teacher uuid) from public, anon;
grant execute on function private.rpc_admin_reset_teacher_mfa(p_teacher uuid) to authenticated, service_role;
create function public.admin_reset_teacher_mfa(p_teacher uuid)
returns void
language sql volatile security invoker set search_path = ''
as $$ select private.rpc_admin_reset_teacher_mfa($1) $$;
revoke all on function public.admin_reset_teacher_mfa(p_teacher uuid) from public, anon;
grant execute on function public.admin_reset_teacher_mfa(p_teacher uuid) to authenticated, service_role;

alter function public.admin_set_disabled(target uuid, value boolean) rename to rpc_admin_set_disabled;
alter function public.rpc_admin_set_disabled(target uuid, value boolean) set schema private;
revoke all on function private.rpc_admin_set_disabled(target uuid, value boolean) from public, anon;
grant execute on function private.rpc_admin_set_disabled(target uuid, value boolean) to authenticated, service_role;
create function public.admin_set_disabled(target uuid, value boolean)
returns void
language sql volatile security invoker set search_path = ''
as $$ select private.rpc_admin_set_disabled($1, $2) $$;
revoke all on function public.admin_set_disabled(target uuid, value boolean) from public, anon;
grant execute on function public.admin_set_disabled(target uuid, value boolean) to authenticated, service_role;

alter function public.admin_stats() rename to rpc_admin_stats;
alter function public.rpc_admin_stats() set schema private;
revoke all on function private.rpc_admin_stats() from public, anon;
grant execute on function private.rpc_admin_stats() to authenticated, service_role;
create function public.admin_stats()
returns jsonb
language sql stable security invoker set search_path = ''
as $$ select private.rpc_admin_stats() $$;
revoke all on function public.admin_stats() from public, anon;
grant execute on function public.admin_stats() to authenticated, service_role;

alter function public.create_teacher_classroom(p_name text, p_expiry_days integer) rename to rpc_create_teacher_classroom;
alter function public.rpc_create_teacher_classroom(p_name text, p_expiry_days integer) set schema private;
revoke all on function private.rpc_create_teacher_classroom(p_name text, p_expiry_days integer) from public, anon;
grant execute on function private.rpc_create_teacher_classroom(p_name text, p_expiry_days integer) to authenticated, service_role;
create function public.create_teacher_classroom(p_name text, p_expiry_days integer)
returns uuid
language sql volatile security invoker set search_path = ''
as $$ select private.rpc_create_teacher_classroom($1, $2) $$;
revoke all on function public.create_teacher_classroom(p_name text, p_expiry_days integer) from public, anon;
grant execute on function public.create_teacher_classroom(p_name text, p_expiry_days integer) to authenticated, service_role;

alter function public.decide_classroom_join_request(p_classroom_id uuid, p_student_id uuid, p_approve boolean) rename to rpc_decide_classroom_join_request;
alter function public.rpc_decide_classroom_join_request(p_classroom_id uuid, p_student_id uuid, p_approve boolean) set schema private;
revoke all on function private.rpc_decide_classroom_join_request(p_classroom_id uuid, p_student_id uuid, p_approve boolean) from public, anon;
grant execute on function private.rpc_decide_classroom_join_request(p_classroom_id uuid, p_student_id uuid, p_approve boolean) to authenticated, service_role;
create function public.decide_classroom_join_request(p_classroom_id uuid, p_student_id uuid, p_approve boolean)
returns void
language sql volatile security invoker set search_path = ''
as $$ select private.rpc_decide_classroom_join_request($1, $2, $3) $$;
revoke all on function public.decide_classroom_join_request(p_classroom_id uuid, p_student_id uuid, p_approve boolean) from public, anon;
grant execute on function public.decide_classroom_join_request(p_classroom_id uuid, p_student_id uuid, p_approve boolean) to authenticated, service_role;

alter function public.join_teacher_classroom(p_join_code text) rename to rpc_join_teacher_classroom;
alter function public.rpc_join_teacher_classroom(p_join_code text) set schema private;
revoke all on function private.rpc_join_teacher_classroom(p_join_code text) from public, anon;
grant execute on function private.rpc_join_teacher_classroom(p_join_code text) to authenticated, service_role;
create function public.join_teacher_classroom(p_join_code text)
returns uuid
language sql volatile security invoker set search_path = ''
as $$ select private.rpc_join_teacher_classroom($1) $$;
revoke all on function public.join_teacher_classroom(p_join_code text) from public, anon;
grant execute on function public.join_teacher_classroom(p_join_code text) to authenticated, service_role;

alter function public.mfa_recovery_codes_left() rename to rpc_mfa_recovery_codes_left;
alter function public.rpc_mfa_recovery_codes_left() set schema private;
revoke all on function private.rpc_mfa_recovery_codes_left() from public, anon;
grant execute on function private.rpc_mfa_recovery_codes_left() to authenticated, service_role;
create function public.mfa_recovery_codes_left()
returns integer
language sql stable security invoker set search_path = ''
as $$ select private.rpc_mfa_recovery_codes_left() $$;
revoke all on function public.mfa_recovery_codes_left() from public, anon;
grant execute on function public.mfa_recovery_codes_left() to authenticated, service_role;

alter function public.rename_teacher_classroom(p_classroom_id uuid, p_name text) rename to rpc_rename_teacher_classroom;
alter function public.rpc_rename_teacher_classroom(p_classroom_id uuid, p_name text) set schema private;
revoke all on function private.rpc_rename_teacher_classroom(p_classroom_id uuid, p_name text) from public, anon;
grant execute on function private.rpc_rename_teacher_classroom(p_classroom_id uuid, p_name text) to authenticated, service_role;
create function public.rename_teacher_classroom(p_classroom_id uuid, p_name text)
returns void
language sql volatile security invoker set search_path = ''
as $$ select private.rpc_rename_teacher_classroom($1, $2) $$;
revoke all on function public.rename_teacher_classroom(p_classroom_id uuid, p_name text) from public, anon;
grant execute on function public.rename_teacher_classroom(p_classroom_id uuid, p_name text) to authenticated, service_role;

alter function public.replace_mfa_recovery_codes(p_codes text[]) rename to rpc_replace_mfa_recovery_codes;
alter function public.rpc_replace_mfa_recovery_codes(p_codes text[]) set schema private;
revoke all on function private.rpc_replace_mfa_recovery_codes(p_codes text[]) from public, anon;
grant execute on function private.rpc_replace_mfa_recovery_codes(p_codes text[]) to authenticated, service_role;
create function public.replace_mfa_recovery_codes(p_codes text[])
returns void
language sql volatile security invoker set search_path = ''
as $$ select private.rpc_replace_mfa_recovery_codes($1) $$;
revoke all on function public.replace_mfa_recovery_codes(p_codes text[]) from public, anon;
grant execute on function public.replace_mfa_recovery_codes(p_codes text[]) to authenticated, service_role;

alter function public.rotate_teacher_classroom_code(p_classroom_id uuid, p_expiry_days integer) rename to rpc_rotate_teacher_classroom_code;
alter function public.rpc_rotate_teacher_classroom_code(p_classroom_id uuid, p_expiry_days integer) set schema private;
revoke all on function private.rpc_rotate_teacher_classroom_code(p_classroom_id uuid, p_expiry_days integer) from public, anon;
grant execute on function private.rpc_rotate_teacher_classroom_code(p_classroom_id uuid, p_expiry_days integer) to authenticated, service_role;
create function public.rotate_teacher_classroom_code(p_classroom_id uuid, p_expiry_days integer)
returns text
language sql volatile security invoker set search_path = ''
as $$ select private.rpc_rotate_teacher_classroom_code($1, $2) $$;
revoke all on function public.rotate_teacher_classroom_code(p_classroom_id uuid, p_expiry_days integer) from public, anon;
grant execute on function public.rotate_teacher_classroom_code(p_classroom_id uuid, p_expiry_days integer) to authenticated, service_role;

alter function public.set_classroom_lesson_share(p_lesson_id uuid, p_classroom_id uuid, p_shared boolean) rename to rpc_set_classroom_lesson_share;
alter function public.rpc_set_classroom_lesson_share(p_lesson_id uuid, p_classroom_id uuid, p_shared boolean) set schema private;
revoke all on function private.rpc_set_classroom_lesson_share(p_lesson_id uuid, p_classroom_id uuid, p_shared boolean) from public, anon;
grant execute on function private.rpc_set_classroom_lesson_share(p_lesson_id uuid, p_classroom_id uuid, p_shared boolean) to authenticated, service_role;
create function public.set_classroom_lesson_share(p_lesson_id uuid, p_classroom_id uuid, p_shared boolean)
returns void
language sql volatile security invoker set search_path = ''
as $$ select private.rpc_set_classroom_lesson_share($1, $2, $3) $$;
revoke all on function public.set_classroom_lesson_share(p_lesson_id uuid, p_classroom_id uuid, p_shared boolean) from public, anon;
grant execute on function public.set_classroom_lesson_share(p_lesson_id uuid, p_classroom_id uuid, p_shared boolean) to authenticated, service_role;

alter function public.set_classroom_material_share(p_material_id uuid, p_classroom_id uuid, p_shared boolean) rename to rpc_set_classroom_material_share;
alter function public.rpc_set_classroom_material_share(p_material_id uuid, p_classroom_id uuid, p_shared boolean) set schema private;
revoke all on function private.rpc_set_classroom_material_share(p_material_id uuid, p_classroom_id uuid, p_shared boolean) from public, anon;
grant execute on function private.rpc_set_classroom_material_share(p_material_id uuid, p_classroom_id uuid, p_shared boolean) to authenticated, service_role;
create function public.set_classroom_material_share(p_material_id uuid, p_classroom_id uuid, p_shared boolean)
returns void
language sql volatile security invoker set search_path = ''
as $$ select private.rpc_set_classroom_material_share($1, $2, $3) $$;
revoke all on function public.set_classroom_material_share(p_material_id uuid, p_classroom_id uuid, p_shared boolean) from public, anon;
grant execute on function public.set_classroom_material_share(p_material_id uuid, p_classroom_id uuid, p_shared boolean) to authenticated, service_role;

alter function public.set_teacher_classroom_archived(p_classroom_id uuid, p_archived boolean) rename to rpc_set_teacher_classroom_archived;
alter function public.rpc_set_teacher_classroom_archived(p_classroom_id uuid, p_archived boolean) set schema private;
revoke all on function private.rpc_set_teacher_classroom_archived(p_classroom_id uuid, p_archived boolean) from public, anon;
grant execute on function private.rpc_set_teacher_classroom_archived(p_classroom_id uuid, p_archived boolean) to authenticated, service_role;
create function public.set_teacher_classroom_archived(p_classroom_id uuid, p_archived boolean)
returns void
language sql volatile security invoker set search_path = ''
as $$ select private.rpc_set_teacher_classroom_archived($1, $2) $$;
revoke all on function public.set_teacher_classroom_archived(p_classroom_id uuid, p_archived boolean) from public, anon;
grant execute on function public.set_teacher_classroom_archived(p_classroom_id uuid, p_archived boolean) to authenticated, service_role;

alter function public.student_pending_join_requests() rename to rpc_student_pending_join_requests;
alter function public.rpc_student_pending_join_requests() set schema private;
revoke all on function private.rpc_student_pending_join_requests() from public, anon;
grant execute on function private.rpc_student_pending_join_requests() to authenticated, service_role;
create function public.student_pending_join_requests()
returns TABLE(classroom_id uuid, classroom_name text, teacher_name text, teacher_university text, requested_at timestamp with time zone)
language sql stable security invoker set search_path = ''
as $$ select * from private.rpc_student_pending_join_requests() $$;
revoke all on function public.student_pending_join_requests() from public, anon;
grant execute on function public.student_pending_join_requests() to authenticated, service_role;

alter function public.student_teacher_classrooms() rename to rpc_student_teacher_classrooms;
alter function public.rpc_student_teacher_classrooms() set schema private;
revoke all on function private.rpc_student_teacher_classrooms() from public, anon;
grant execute on function private.rpc_student_teacher_classrooms() to authenticated, service_role;
create function public.student_teacher_classrooms()
returns TABLE(classroom_id uuid, classroom_name text, teacher_id uuid, teacher_name text, teacher_university text, joined_at timestamp with time zone, archived_at timestamp with time zone)
language sql stable security invoker set search_path = ''
as $$ select * from private.rpc_student_teacher_classrooms() $$;
revoke all on function public.student_teacher_classrooms() from public, anon;
grant execute on function public.student_teacher_classrooms() to authenticated, service_role;

alter function public.teacher_classroom_rosters() rename to rpc_teacher_classroom_rosters;
alter function public.rpc_teacher_classroom_rosters() set schema private;
revoke all on function private.rpc_teacher_classroom_rosters() from public, anon;
grant execute on function private.rpc_teacher_classroom_rosters() to authenticated, service_role;
create function public.teacher_classroom_rosters()
returns TABLE(classroom_id uuid, student_id uuid, full_name text, university text, joined_at timestamp with time zone)
language sql stable security invoker set search_path = ''
as $$ select * from private.rpc_teacher_classroom_rosters() $$;
revoke all on function public.teacher_classroom_rosters() from public, anon;
grant execute on function public.teacher_classroom_rosters() to authenticated, service_role;

alter function public.teacher_classrooms_overview() rename to rpc_teacher_classrooms_overview;
alter function public.rpc_teacher_classrooms_overview() set schema private;
revoke all on function private.rpc_teacher_classrooms_overview() from public, anon;
grant execute on function private.rpc_teacher_classrooms_overview() to authenticated, service_role;
create function public.teacher_classrooms_overview()
returns TABLE(classroom_id uuid, name text, join_code text, join_code_expires_at timestamp with time zone, archived_at timestamp with time zone, created_at timestamp with time zone, member_count bigint, pending_count bigint)
language sql stable security invoker set search_path = ''
as $$ select * from private.rpc_teacher_classrooms_overview() $$;
revoke all on function public.teacher_classrooms_overview() from public, anon;
grant execute on function public.teacher_classrooms_overview() to authenticated, service_role;

alter function public.teacher_pending_join_requests() rename to rpc_teacher_pending_join_requests;
alter function public.rpc_teacher_pending_join_requests() set schema private;
revoke all on function private.rpc_teacher_pending_join_requests() from public, anon;
grant execute on function private.rpc_teacher_pending_join_requests() to authenticated, service_role;
create function public.teacher_pending_join_requests()
returns TABLE(classroom_id uuid, student_id uuid, full_name text, university text, requested_at timestamp with time zone)
language sql stable security invoker set search_path = ''
as $$ select * from private.rpc_teacher_pending_join_requests() $$;
revoke all on function public.teacher_pending_join_requests() from public, anon;
grant execute on function public.teacher_pending_join_requests() to authenticated, service_role;

alter function public.use_mfa_recovery_code(p_code text) rename to rpc_use_mfa_recovery_code;
alter function public.rpc_use_mfa_recovery_code(p_code text) set schema private;
revoke all on function private.rpc_use_mfa_recovery_code(p_code text) from public, anon;
grant execute on function private.rpc_use_mfa_recovery_code(p_code text) to authenticated, service_role;
create function public.use_mfa_recovery_code(p_code text)
returns boolean
language sql volatile security invoker set search_path = ''
as $$ select private.rpc_use_mfa_recovery_code($1) $$;
revoke all on function public.use_mfa_recovery_code(p_code text) from public, anon;
grant execute on function public.use_mfa_recovery_code(p_code text) to authenticated, service_role;

notify pgrst, 'reload schema';
