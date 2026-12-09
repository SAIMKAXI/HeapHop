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
