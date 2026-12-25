-- Classroom and file rules.
--
--  1. A teacher can have at most 5 classrooms in total, archived ones included. Deleting a
--     classroom frees its place.
--  2. A classroom holds at most 70 students.
--  3. A student can be in at most 3 classrooms that are not archived.
--  4. A student can send at most 10 join requests to one classroom, and must wait 10 hours after
--     a rejection before asking that classroom again.
--  5. Teachers can delete their own classrooms.
--  6. Files: at most 10 MiB each and 200 MiB in total per teacher.

-- ---------------------------------------------------------------------------------------------
-- 1. Five classrooms per teacher, archived included
-- ---------------------------------------------------------------------------------------------

create or replace function private.enforce_active_classroom_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    perform pg_advisory_xact_lock(hashtextextended('heaphop-classroom-limit:' || new.teacher_id::text, 0));
    if (select count(*) from public.teacher_classrooms c where c.teacher_id = new.teacher_id) >= 5 then
      raise exception 'a teacher can have at most 5 classrooms, archived ones included' using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;
comment on function private.enforce_active_classroom_limit() is
  'At most 5 classrooms per teacher in total (archived included). Deleting a classroom frees a place.';

-- ---------------------------------------------------------------------------------------------
-- 2-4. Join requests: classroom size, student limit, attempts and the wait after a rejection
-- ---------------------------------------------------------------------------------------------

-- One row per student and classroom: how many requests they have sent and when the last one was
-- rejected. Kept after approval or rejection so the limits hold.
create table if not exists private.classroom_join_attempts (
  classroom_id uuid not null references public.teacher_classrooms (id) on delete cascade,
  student_id uuid not null references public.profiles (id) on delete cascade,
  attempts integer not null default 0 check (attempts between 0 and 10),
  last_rejected_at timestamptz,
  primary key (classroom_id, student_id)
);
revoke all on private.classroom_join_attempts from public, anon, authenticated;

-- Requests already pending count as the first attempt.
insert into private.classroom_join_attempts (classroom_id, student_id, attempts)
select classroom_id, student_id, 1 from public.teacher_classroom_join_requests
on conflict do nothing;

create or replace function private.active_classroom_count(p_student uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::integer
  from public.teacher_classroom_memberships m
  join public.teacher_classrooms c on c.id = m.classroom_id
  where m.student_id = p_student and c.archived_at is null;
$$;
revoke all on function private.active_classroom_count(uuid) from public, anon, authenticated;

-- Error codes the app turns into plain messages:
--   HH010 the classroom is full (70 students)
--   HH011 the student is already in 3 classrooms
--   HH012 10 requests to this classroom have been used
--   HH013 the 10-hour wait after a rejection is not over (the hint holds when it ends)
create or replace function private.rpc_join_teacher_classroom(p_join_code text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  target uuid;
  me uuid := (select auth.uid());
  attempt private.classroom_join_attempts;
begin
  perform private.assert_active_student();
  if p_join_code is null or p_join_code !~ '^[A-Fa-f0-9]{10}$' then
    raise exception 'invalid classroom code' using errcode = '22023';
  end if;

  select classroom.id into target
  from public.teacher_classrooms classroom
  join public.profiles teacher_profile on teacher_profile.id = classroom.teacher_id
  where classroom.join_code = upper(p_join_code)
    and classroom.archived_at is null
    and (classroom.join_code_expires_at is null or classroom.join_code_expires_at > now())
    and teacher_profile.role = 'teacher'::public.app_role
    and not teacher_profile.disabled;

  -- Unknown, expired and archived codes are indistinguishable to the caller.
  if target is null then
    raise exception 'classroom code not found or expired' using errcode = 'P0002';
  end if;

  if exists (select 1 from public.teacher_classroom_memberships m where m.classroom_id = target and m.student_id = me)
     or exists (select 1 from public.teacher_classroom_join_requests r where r.classroom_id = target and r.student_id = me) then
    return target;
  end if;

  if (select private.active_classroom_count(me)) >= 3 then
    raise exception 'a student can be in at most 3 classrooms at a time' using errcode = 'HH011';
  end if;
  if (select count(*) from public.teacher_classroom_memberships m where m.classroom_id = target) >= 70 then
    raise exception 'this classroom is full' using errcode = 'HH010';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('heaphop-join:' || target::text || ':' || me::text, 0));
  select * into attempt from private.classroom_join_attempts a where a.classroom_id = target and a.student_id = me;
  if coalesce(attempt.attempts, 0) >= 10 then
    raise exception 'no join requests left for this classroom' using errcode = 'HH012';
  end if;
  if attempt.last_rejected_at is not null and attempt.last_rejected_at > now() - interval '10 hours' then
    raise exception 'wait before asking this classroom again' using errcode = 'HH013',
      hint = to_char((attempt.last_rejected_at + interval '10 hours') at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"');
  end if;

  if (select count(*) from public.teacher_classroom_join_requests r where r.classroom_id = target) >= 200 then
    raise exception 'this classroom has too many pending requests' using errcode = '54000';
  end if;

  insert into public.teacher_classroom_join_requests (classroom_id, student_id)
  values (target, me)
  on conflict (classroom_id, student_id) do nothing;
  insert into private.classroom_join_attempts (classroom_id, student_id, attempts)
  values (target, me, 1)
  on conflict (classroom_id, student_id) do update set attempts = private.classroom_join_attempts.attempts + 1;
  return target;
end;
$$;

create or replace function private.rpc_decide_classroom_join_request(p_classroom_id uuid, p_student_id uuid, p_approve boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.owned_classroom(p_classroom_id, coalesce(p_approve, false));
  if not exists (
    select 1 from public.teacher_classroom_join_requests
    where classroom_id = p_classroom_id and student_id = p_student_id
  ) then
    raise exception 'join request not found' using errcode = 'P0002';
  end if;
  if p_approve then
    if not exists (
      select 1 from public.profiles p
      where p.id = p_student_id and p.role = 'student'::public.app_role and not p.disabled
    ) then
      raise exception 'that student account is no longer active' using errcode = 'P0002';
    end if;
    perform pg_advisory_xact_lock(hashtextextended('heaphop-classroom-size:' || p_classroom_id::text, 0));
    if (select count(*) from public.teacher_classroom_memberships m where m.classroom_id = p_classroom_id) >= 70 then
      raise exception 'this classroom is full' using errcode = 'HH010';
    end if;
    if (select private.active_classroom_count(p_student_id)) >= 3 then
      raise exception 'that student is already in 3 classrooms' using errcode = 'HH011';
    end if;
  end if;
  delete from public.teacher_classroom_join_requests
  where classroom_id = p_classroom_id and student_id = p_student_id;
  if p_approve then
    insert into public.teacher_classroom_memberships (classroom_id, student_id)
    values (p_classroom_id, p_student_id)
    on conflict (classroom_id, student_id) do nothing;
  else
    insert into private.classroom_join_attempts (classroom_id, student_id, attempts, last_rejected_at)
    values (p_classroom_id, p_student_id, 1, now())
    on conflict (classroom_id, student_id) do update set last_rejected_at = now();
  end if;
  perform private.write_audit(
    case when p_approve then 'classroom.join_approved' else 'classroom.join_rejected' end,
    'classroom', p_classroom_id, jsonb_build_object('student_id', p_student_id));
end;
$$;

-- A student sees how many requests they have left for each classroom they have asked.
create or replace function private.rpc_student_join_request_limits()
returns table (classroom_id uuid, requests_left integer, retry_after timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.assert_active_student();
  return query
    select a.classroom_id, 10 - a.attempts,
      case when a.last_rejected_at > now() - interval '10 hours' then a.last_rejected_at + interval '10 hours' end
    from private.classroom_join_attempts a
    where a.student_id = (select auth.uid());
end;
$$;
revoke all on function private.rpc_student_join_request_limits() from public, anon;
grant execute on function private.rpc_student_join_request_limits() to authenticated, service_role;
create function public.student_join_request_limits()
returns table (classroom_id uuid, requests_left integer, retry_after timestamptz)
language sql stable security invoker set search_path = ''
as $$ select * from private.rpc_student_join_request_limits() $$;
revoke all on function public.student_join_request_limits() from public, anon;
grant execute on function public.student_join_request_limits() to authenticated, service_role;

-- ---------------------------------------------------------------------------------------------
-- 5. Teachers delete their own classrooms
-- ---------------------------------------------------------------------------------------------

-- The teacher retypes the classroom name. Memberships, pending requests and shares go with it;
-- the lessons and files themselves stay in the teacher's library. The audit trigger records it.
create or replace function private.rpc_delete_teacher_classroom(p_classroom_id uuid, p_confirm_name text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  classroom public.teacher_classrooms;
begin
  classroom := private.owned_classroom(p_classroom_id, false);
  if p_confirm_name is null or btrim(p_confirm_name) <> classroom.name then
    raise exception 'type the classroom name to confirm' using errcode = '22023';
  end if;
  delete from public.teacher_classrooms where id = p_classroom_id;
end;
$$;
revoke all on function private.rpc_delete_teacher_classroom(uuid, text) from public, anon;
grant execute on function private.rpc_delete_teacher_classroom(uuid, text) to authenticated, service_role;
create function public.delete_teacher_classroom(p_classroom_id uuid, p_confirm_name text)
returns void
language sql volatile security invoker set search_path = ''
as $$ select private.rpc_delete_teacher_classroom($1, $2) $$;
revoke all on function public.delete_teacher_classroom(uuid, text) from public, anon;
grant execute on function public.delete_teacher_classroom(uuid, text) to authenticated, service_role;

-- ---------------------------------------------------------------------------------------------
-- 6. Files: 10 MiB each, 200 MiB per teacher
-- ---------------------------------------------------------------------------------------------

alter table public.teacher_materials drop constraint if exists teacher_materials_size_bytes_check;
alter table public.teacher_materials add constraint teacher_materials_size_bytes_check
  check (size_bytes between 1 and 10485760);

update storage.buckets set file_size_limit = 10485760 where id = 'teacher-materials';

create or replace function private.enforce_teacher_storage_quota()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('heaphop-storage-quota:' || new.teacher_id::text, 0));
  if (select coalesce(sum(m.size_bytes), 0) from public.teacher_materials m where m.teacher_id = new.teacher_id)
     + new.size_bytes > 209715200 then
    raise exception 'a teacher can store at most 200 MiB of files' using errcode = 'HH020';
  end if;
  return new;
end;
$$;
revoke all on function private.enforce_teacher_storage_quota() from public, anon, authenticated;
drop trigger if exists teacher_materials_storage_quota on public.teacher_materials;
create trigger teacher_materials_storage_quota
  before insert on public.teacher_materials
  for each row execute function private.enforce_teacher_storage_quota();

notify pgrst, 'reload schema';
