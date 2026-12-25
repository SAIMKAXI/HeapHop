-- Students can leave a classroom, and are told when a teacher turned down their request.
-- Additive and safe to run twice.

-- ---------------------------------------------------------------------------------------------
-- 1. Leaving a classroom
-- ---------------------------------------------------------------------------------------------

-- Until now only teachers could delete memberships. The audit trigger already records a student
-- deleting their own as classroom.member_left.
drop policy if exists "students leave own classrooms" on public.teacher_classroom_memberships;
create policy "students leave own classrooms"
  on public.teacher_classroom_memberships for delete to authenticated
  using (student_id = (select auth.uid()) and exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.role = 'student'::public.app_role and not p.disabled
  ));

-- ---------------------------------------------------------------------------------------------
-- 2. Rejected requests
-- ---------------------------------------------------------------------------------------------

-- An approval ends an earlier rejection. Without this, a student who was rejected, later approved
-- and then left would be told they were turned down.
create or replace function private.clear_join_rejection()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update private.classroom_join_attempts
  set last_rejected_at = null
  where classroom_id = new.classroom_id and student_id = new.student_id and last_rejected_at is not null;
  return new;
end;
$$;
revoke all on function private.clear_join_rejection() from public, anon, authenticated;
drop trigger if exists teacher_classroom_memberships_clear_rejection on public.teacher_classroom_memberships;
create trigger teacher_classroom_memberships_clear_rejection
  after insert on public.teacher_classroom_memberships
  for each row execute function private.clear_join_rejection();

-- The student's requests turned down in the last 14 days, unless they have asked again, are
-- enrolled, or the classroom is archived. The names are the ones their pending request showed.
create or replace function private.rpc_student_rejected_join_requests()
returns table (
  classroom_id uuid,
  classroom_name text,
  teacher_name text,
  teacher_university text,
  rejected_at timestamptz,
  requests_left integer,
  retry_after timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
begin
  perform private.assert_active_student();
  return query
    select c.id, c.name, t.full_name, t.university, a.last_rejected_at, 10 - a.attempts,
      case when a.last_rejected_at > now() - interval '10 hours' then a.last_rejected_at + interval '10 hours' end
    from private.classroom_join_attempts a
    join public.teacher_classrooms c on c.id = a.classroom_id
    join public.profiles t on t.id = c.teacher_id
    where a.student_id = me
      and a.last_rejected_at > now() - interval '14 days'
      and c.archived_at is null
      and not exists (select 1 from public.teacher_classroom_memberships m where m.classroom_id = c.id and m.student_id = me)
      and not exists (select 1 from public.teacher_classroom_join_requests r where r.classroom_id = c.id and r.student_id = me)
    order by a.last_rejected_at desc;
end;
$$;
revoke all on function private.rpc_student_rejected_join_requests() from public, anon;
grant execute on function private.rpc_student_rejected_join_requests() to authenticated, service_role;

create or replace function public.student_rejected_join_requests()
returns table (
  classroom_id uuid,
  classroom_name text,
  teacher_name text,
  teacher_university text,
  rejected_at timestamptz,
  requests_left integer,
  retry_after timestamptz
)
language sql stable security invoker set search_path = ''
as $$ select * from private.rpc_student_rejected_join_requests() $$;
revoke all on function public.student_rejected_join_requests() from public, anon;
grant execute on function public.student_rejected_join_requests() to authenticated, service_role;

notify pgrst, 'reload schema';
