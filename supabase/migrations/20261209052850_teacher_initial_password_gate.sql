-- Force each newly provisioned teacher to change the administrator-issued password
-- before reading or modifying private CMS tables or storage objects.
create or replace function private.teacher_password_ready()
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce(auth.jwt() -> 'app_metadata' ->> 'must_change_password', 'false') <> 'true';
$$;
revoke all on function private.teacher_password_ready() from public, anon;
grant execute on function private.teacher_password_ready() to authenticated;

drop policy if exists "teachers read own active workspace" on public.teacher_workspaces;
create policy "teachers read own active workspace"
  on public.teacher_workspaces for select to authenticated
  using (
    teacher_id = (select auth.uid())
    and (select private.teacher_password_ready())
    and exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.role = 'teacher'::public.app_role and not p.disabled
    )
  );

drop policy if exists "active teachers read own lesson drafts" on public.teacher_lessons;
create policy "active teachers read own lesson drafts"
  on public.teacher_lessons for select to authenticated
  using (teacher_id = (select auth.uid())
    and (select private.teacher_password_ready())
    and exists (select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.role = 'teacher'::public.app_role and not p.disabled));

drop policy if exists "active teachers create own lesson drafts" on public.teacher_lessons;
create policy "active teachers create own lesson drafts"
  on public.teacher_lessons for insert to authenticated
  with check (teacher_id = (select auth.uid())
    and (select private.teacher_password_ready())
    and exists (select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.role = 'teacher'::public.app_role and not p.disabled));

drop policy if exists "active teachers update own lesson drafts" on public.teacher_lessons;
create policy "active teachers update own lesson drafts"
  on public.teacher_lessons for update to authenticated
  using (teacher_id = (select auth.uid())
    and (select private.teacher_password_ready())
    and exists (select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.role = 'teacher'::public.app_role and not p.disabled))
  with check (teacher_id = (select auth.uid())
    and (select private.teacher_password_ready())
    and exists (select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.role = 'teacher'::public.app_role and not p.disabled));

drop policy if exists "active teachers delete own lesson drafts" on public.teacher_lessons;
create policy "active teachers delete own lesson drafts"
  on public.teacher_lessons for delete to authenticated
  using (teacher_id = (select auth.uid())
    and (select private.teacher_password_ready())
    and exists (select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.role = 'teacher'::public.app_role and not p.disabled));

-- This security-definer helper is used by teacher classroom policies; auth.jwt() still
-- refers to the invoking teacher's signed token.
create or replace function private.teacher_owns_classroom(p_classroom_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.teacher_classrooms c
    join public.profiles p on p.id = c.teacher_id
    where c.id = p_classroom_id and c.teacher_id = (select auth.uid())
      and p.role = 'teacher'::public.app_role and not p.disabled
      and (select private.teacher_password_ready())
  );
$$;

drop policy if exists "active teachers read own materials" on public.teacher_materials;
create policy "active teachers read own materials"
  on public.teacher_materials for select to authenticated
  using (teacher_id = (select auth.uid())
    and (select private.teacher_password_ready())
    and exists (select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.role = 'teacher'::public.app_role and not p.disabled));

drop policy if exists "active teachers upload own materials" on public.teacher_materials;
create policy "active teachers upload own materials"
  on public.teacher_materials for insert to authenticated
  with check (teacher_id = (select auth.uid())
    and storage_path = teacher_id::text || '/' || id::text || '.' || file_extension
    and (select private.teacher_password_ready())
    and exists (select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.role = 'teacher'::public.app_role and not p.disabled));

drop policy if exists "active teachers share own materials" on public.teacher_materials;
create policy "active teachers share own materials"
  on public.teacher_materials for update to authenticated
  using (teacher_id = (select auth.uid())
    and (select private.teacher_password_ready())
    and exists (select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.role = 'teacher'::public.app_role and not p.disabled))
  with check (teacher_id = (select auth.uid())
    and (select private.teacher_password_ready())
    and exists (select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.role = 'teacher'::public.app_role and not p.disabled));

drop policy if exists "active teachers delete own materials" on public.teacher_materials;
create policy "active teachers delete own materials"
  on public.teacher_materials for delete to authenticated
  using (teacher_id = (select auth.uid())
    and (select private.teacher_password_ready())
    and exists (select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.role = 'teacher'::public.app_role and not p.disabled));

drop policy if exists "teachers upload own classroom materials" on storage.objects;
create policy "teachers upload own classroom materials"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'teacher-materials'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and name ~* '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(pdf|docx|cpp|cc|cxx|h|hpp|txt)$'
    and (select private.teacher_password_ready())
    and exists (select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.role = 'teacher'::public.app_role and not p.disabled));

drop policy if exists "teachers read their own classroom materials" on storage.objects;
create policy "teachers read their own classroom materials"
  on storage.objects for select to authenticated
  using (bucket_id = 'teacher-materials'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and (select private.teacher_password_ready())
    and exists (select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.role = 'teacher'::public.app_role and not p.disabled));

drop policy if exists "teachers remove own classroom materials" on storage.objects;
create policy "teachers remove own classroom materials"
  on storage.objects for delete to authenticated
  using (bucket_id = 'teacher-materials'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and (select private.teacher_password_ready())
    and exists (select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.role = 'teacher'::public.app_role and not p.disabled));

-- SECURITY DEFINER classroom RPCs also need the trusted first-login gate. Table
-- policies cannot protect these function bodies because they execute as the owner.
create or replace function public.teacher_classroom_invite_code()
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  result text;
begin
  if not (select private.teacher_password_ready()) then
    raise exception 'change your initial password first' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid())
      and p.role = 'teacher'::public.app_role
      and not p.disabled
  ) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  select c.join_code into result
  from public.teacher_classrooms c
  where c.teacher_id = (select auth.uid());
  if result is null then
    raise exception 'classroom unavailable' using errcode = 'P0002';
  end if;
  return result;
end;
$$;

create or replace function public.rotate_teacher_classroom_invite_code()
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  result text;
begin
  if not (select private.teacher_password_ready()) then
    raise exception 'change your initial password first' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid())
      and p.role = 'teacher'::public.app_role
      and not p.disabled
  ) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  update public.teacher_classrooms
  set join_code = upper(substr(encode(gen_random_bytes(8), 'hex'), 1, 10))
  where teacher_id = (select auth.uid())
  returning join_code into result;
  if result is null then
    raise exception 'classroom unavailable' using errcode = 'P0002';
  end if;
  return result;
end;
$$;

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
  if not (select private.teacher_password_ready()) then
    raise exception 'change your initial password first' using errcode = '42501';
  end if;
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
