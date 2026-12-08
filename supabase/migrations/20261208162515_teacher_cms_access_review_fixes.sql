-- Follow-up hardening after the full teacher CMS flow review.
-- Inactive or demoted teachers must not leave their old classroom visible,
-- keep previously shared lessons readable, or accept new classroom joins.

create or replace function private.student_in_classroom(p_classroom_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.teacher_classroom_memberships membership
    join public.teacher_classrooms classroom on classroom.id = membership.classroom_id
    join public.profiles student on student.id = membership.student_id
    join public.profiles teacher_profile on teacher_profile.id = classroom.teacher_id
    where membership.classroom_id = p_classroom_id
      and membership.student_id = (select auth.uid())
      and student.role = 'student'::public.app_role
      and not student.disabled
      and teacher_profile.role = 'teacher'::public.app_role
      and not teacher_profile.disabled
  );
$$;

create or replace function private.student_in_teacher_classroom(p_teacher_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.teacher_classroom_memberships membership
    join public.teacher_classrooms classroom on classroom.id = membership.classroom_id
    join public.profiles student on student.id = membership.student_id
    join public.profiles teacher_profile on teacher_profile.id = classroom.teacher_id
    where classroom.teacher_id = p_teacher_id
      and membership.student_id = (select auth.uid())
      and student.role = 'student'::public.app_role
      and not student.disabled
      and teacher_profile.role = 'teacher'::public.app_role
      and not teacher_profile.disabled
  );
$$;

revoke all on function private.student_in_classroom(uuid) from public, anon;
revoke all on function private.student_in_teacher_classroom(uuid) from public, anon;
grant execute on function private.student_in_classroom(uuid) to authenticated;
grant execute on function private.student_in_teacher_classroom(uuid) to authenticated;

-- Do not allow a disabled or demoted teacher's old invite code to accept new students.
create or replace function public.join_teacher_classroom(p_join_code text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  target uuid;
begin
  if not exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid())
      and p.role = 'student'::public.app_role
      and not p.disabled
  ) then
    raise exception 'only active students may join a classroom' using errcode = '42501';
  end if;

  if p_join_code is null or p_join_code !~ '^[A-Fa-f0-9]{10}$' then
    raise exception 'invalid classroom code' using errcode = '22023';
  end if;

  select classroom.id into target
  from public.teacher_classrooms classroom
  join public.profiles teacher_profile on teacher_profile.id = classroom.teacher_id
  where classroom.join_code = upper(p_join_code)
    and teacher_profile.role = 'teacher'::public.app_role
    and not teacher_profile.disabled;

  if target is null then
    raise exception 'classroom code not found' using errcode = 'P0002';
  end if;

  insert into public.teacher_classroom_memberships (classroom_id, student_id)
  values (target, (select auth.uid()))
  on conflict (classroom_id, student_id) do nothing;

  return target;
end;
$$;

revoke all on function public.join_teacher_classroom(text) from public, anon;
grant execute on function public.join_teacher_classroom(text) to authenticated;

-- Return only the safe roster fields a teacher needs; never expose student email addresses.
create or replace function public.teacher_classroom_roster()
returns table (
  student_id uuid,
  full_name text,
  university text,
  joined_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid())
      and p.role = 'teacher'::public.app_role
      and not p.disabled
  ) then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  return query
    select student_profile.id, student_profile.full_name, student_profile.university, membership.joined_at
    from public.teacher_classroom_memberships membership
    join public.teacher_classrooms classroom on classroom.id = membership.classroom_id
    join public.profiles student_profile on student_profile.id = membership.student_id
    where classroom.teacher_id = (select auth.uid())
    order by membership.joined_at desc;
end;
$$;

revoke all on function public.teacher_classroom_roster() from public, anon;
grant execute on function public.teacher_classroom_roster() to authenticated;

-- Give students a distinct, trustworthy classroom identity when they join more than one teacher.
-- The function reveals only the enrolled teacher's name/university, not email or other profiles.
create or replace function public.student_teacher_classrooms()
returns table (
  classroom_id uuid,
  classroom_name text,
  teacher_id uuid,
  teacher_name text,
  teacher_university text,
  joined_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid())
      and p.role = 'student'::public.app_role
      and not p.disabled
  ) then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  return query
    select classroom.id, classroom.name, teacher_profile.id,
      teacher_profile.full_name, teacher_profile.university, membership.joined_at
    from public.teacher_classroom_memberships membership
    join public.teacher_classrooms classroom on classroom.id = membership.classroom_id
    join public.profiles student_profile on student_profile.id = membership.student_id
    join public.profiles teacher_profile on teacher_profile.id = classroom.teacher_id
    where membership.student_id = (select auth.uid())
      and student_profile.role = 'student'::public.app_role
      and not student_profile.disabled
      and teacher_profile.role = 'teacher'::public.app_role
      and not teacher_profile.disabled
    order by membership.joined_at desc;
end;
$$;

revoke all on function public.student_teacher_classrooms() from public, anon;
grant execute on function public.student_teacher_classrooms() to authenticated;
