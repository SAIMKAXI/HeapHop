-- Module 8: explicit teacher-owned classroom membership and lesson sharing.
create table public.teacher_classrooms (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null unique references public.teacher_workspaces (teacher_id) on delete cascade,
  name text not null default 'My Classroom' check (char_length(name) between 2 and 80),
  join_code text not null unique default upper(substr(encode(gen_random_bytes(8), 'hex'), 1, 10)),
  created_at timestamptz not null default now()
);
create table public.teacher_classroom_memberships (
  classroom_id uuid not null references public.teacher_classrooms (id) on delete cascade,
  student_id uuid not null references public.profiles (id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (classroom_id, student_id)
);
create index teacher_classroom_memberships_student_idx on public.teacher_classroom_memberships(student_id, joined_at desc);

alter table public.teacher_classrooms enable row level security;
alter table public.teacher_classrooms force row level security;
alter table public.teacher_classroom_memberships enable row level security;
alter table public.teacher_classroom_memberships force row level security;
revoke all on public.teacher_classrooms from anon, authenticated;
grant select (id, teacher_id, name, created_at) on public.teacher_classrooms to authenticated;
revoke all on public.teacher_classroom_memberships from anon, authenticated;
grant select, delete on public.teacher_classroom_memberships to authenticated;

create or replace function private.teacher_owns_classroom(p_classroom_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.teacher_classrooms c join public.profiles p on p.id = c.teacher_id
    where c.id = p_classroom_id and c.teacher_id = (select auth.uid())
      and p.role = 'teacher'::public.app_role and not p.disabled);
$$;
create or replace function private.student_in_classroom(p_classroom_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.teacher_classroom_memberships m join public.profiles p on p.id = m.student_id
    where m.classroom_id = p_classroom_id and m.student_id = (select auth.uid())
      and p.role = 'student'::public.app_role and not p.disabled);
$$;
create or replace function private.student_in_teacher_classroom(p_teacher_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.teacher_classroom_memberships m
    join public.teacher_classrooms c on c.id = m.classroom_id
    join public.profiles p on p.id = m.student_id
    where c.teacher_id = p_teacher_id and m.student_id = (select auth.uid())
      and p.role = 'student'::public.app_role and not p.disabled);
$$;
revoke all on function private.teacher_owns_classroom(uuid), private.student_in_classroom(uuid), private.student_in_teacher_classroom(uuid) from public, anon;
grant execute on function private.teacher_owns_classroom(uuid), private.student_in_classroom(uuid), private.student_in_teacher_classroom(uuid) to authenticated;

create policy "teachers read own classroom" on public.teacher_classrooms for select to authenticated
using ((select private.teacher_owns_classroom(id)));
create policy "enrolled students read classroom details" on public.teacher_classrooms for select to authenticated
using ((select private.student_in_classroom(id)));
create policy "teachers read own classroom roster" on public.teacher_classroom_memberships for select to authenticated
using ((select private.teacher_owns_classroom(classroom_id)));
create policy "students read own classroom memberships" on public.teacher_classroom_memberships for select to authenticated
using (student_id = (select auth.uid()) and exists (
  select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'student'::public.app_role and not p.disabled
));
create policy "teachers remove own classroom members" on public.teacher_classroom_memberships for delete to authenticated
using ((select private.teacher_owns_classroom(classroom_id)));

create or replace function private.ensure_teacher_classroom()
returns trigger language plpgsql security definer set search_path = '' as $$$
begin
  insert into public.teacher_classrooms (teacher_id) values (new.teacher_id) on conflict (teacher_id) do nothing;
  return new;
end;
$$;
revoke all on function private.ensure_teacher_classroom() from public, anon, authenticated;
create trigger teacher_workspace_provision_classroom after insert on public.teacher_workspaces
for each row execute function private.ensure_teacher_classroom();
insert into public.teacher_classrooms (teacher_id) select teacher_id from public.teacher_workspaces on conflict (teacher_id) do nothing;

create or replace function public.teacher_classroom_invite_code()
returns text language plpgsql stable security definer set search_path = '' as $$$
declare result text;
begin
  if not exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'teacher'::public.app_role and not p.disabled)
  then raise exception 'not allowed' using errcode = '42501'; end if;
  select c.join_code into result from public.teacher_classrooms c where c.teacher_id = (select auth.uid());
  if result is null then raise exception 'classroom unavailable' using errcode = 'P0002'; end if;
  return result;
end;
$$;
revoke all on function public.teacher_classroom_invite_code() from public, anon;
grant execute on function public.teacher_classroom_invite_code() to authenticated;

create or replace function public.rotate_teacher_classroom_invite_code()
returns text language plpgsql security definer set search_path = '' as $$$
declare result text;
begin
  if not exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'teacher'::public.app_role and not p.disabled)
  then raise exception 'not allowed' using errcode = '42501'; end if;
  update public.teacher_classrooms set join_code = upper(substr(encode(gen_random_bytes(8), 'hex'), 1, 10))
    where teacher_id = (select auth.uid()) returning join_code into result;
  if result is null then raise exception 'classroom unavailable' using errcode = 'P0002'; end if;
  return result;
end;
$$;
revoke all on function public.rotate_teacher_classroom_invite_code() from public, anon;
grant execute on function public.rotate_teacher_classroom_invite_code() to authenticated;

create or replace function public.join_teacher_classroom(p_join_code text)
returns uuid language plpgsql security definer set search_path = '' as $$$
declare target uuid;
begin
  if not exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'student'::public.app_role and not p.disabled)
  then raise exception 'only active students may join a classroom' using errcode = '42501'; end if;
  if p_join_code is null or p_join_code !~ '^[A-Fa-f0-9]{10}$' then
    raise exception 'invalid classroom code' using errcode = '22023'; end if;
  select c.id into target from public.teacher_classrooms c where c.join_code = upper(p_join_code);
  if target is null then raise exception 'classroom code not found' using errcode = 'P0002'; end if;
  insert into public.teacher_classroom_memberships (classroom_id, student_id)
  values (target, (select auth.uid())) on conflict (classroom_id, student_id) do nothing;
  return target;
end;
$$;
revoke all on function public.join_teacher_classroom(text) from public, anon;
grant execute on function public.join_teacher_classroom(text) to authenticated;

alter table public.teacher_lessons add column shared_at timestamptz;
grant update (shared_at) on public.teacher_lessons to authenticated;
create policy "enrolled students read explicitly shared lessons" on public.teacher_lessons for select to authenticated
using (shared_at is not null
  and (select private.student_in_teacher_classroom(teacher_lessons.teacher_id)));
