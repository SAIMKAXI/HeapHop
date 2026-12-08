-- Module 9: private teacher-owned teaching materials, stored in a private bucket.
-- Materials become visible to enrolled students only after an explicit share action.

create table public.teacher_materials (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.teacher_workspaces (teacher_id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 2 and 120 and title = btrim(title)),
  description text not null default '' check (char_length(description) <= 500),
  file_name text not null check (char_length(file_name) between 1 and 255 and file_name !~ '[[:cntrl:]]'),
  file_extension text not null check (file_extension in ('pdf', 'docx', 'cpp', 'cc', 'cxx', 'h', 'hpp', 'txt')),
  mime_type text not null check (
    (file_extension = 'pdf' and mime_type = 'application/pdf')
    or (file_extension = 'docx' and mime_type = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document')
    or (file_extension in ('cpp', 'cc', 'cxx', 'h', 'hpp', 'txt') and mime_type = 'text/plain')
  ),
  storage_path text not null unique,
  size_bytes bigint not null check (size_bytes between 1 and 4194304),
  shared_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint teacher_materials_storage_path_owner check (
    storage_path = teacher_id::text || '/' || id::text || '.' || file_extension
  )
);

comment on table public.teacher_materials is
  'Private teacher-owned files. Students can read metadata only after explicit sharing with that teacher''s classroom.';
comment on column public.teacher_materials.storage_path is
  'Object path is fixed to owner UUID / material UUID / validated extension; client cannot change it.';

create index teacher_materials_owner_created_idx on public.teacher_materials (teacher_id, created_at desc);
create index teacher_materials_shared_teacher_idx on public.teacher_materials (teacher_id, shared_at desc) where shared_at is not null;

alter table public.teacher_materials enable row level security;
alter table public.teacher_materials force row level security;

revoke all on public.teacher_materials from anon, authenticated;
grant select, delete on public.teacher_materials to authenticated;
grant insert (id, teacher_id, title, description, file_name, file_extension, mime_type, storage_path, size_bytes)
  on public.teacher_materials to authenticated;
grant update (shared_at) on public.teacher_materials to authenticated;

create policy "active teachers read own materials"
  on public.teacher_materials for select to authenticated
  using (
    teacher_id = (select auth.uid())
    and exists (select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.role = 'teacher'::public.app_role and not p.disabled)
  );

create or replace function private.student_can_read_teacher_materials(p_teacher_id uuid)
returns boolean language sql stable security definer set search_path = '' as $teacher_materials$
  select exists (
    select 1
    from public.teacher_classroom_memberships membership
    join public.teacher_classrooms classroom on classroom.id = membership.classroom_id
    join public.profiles student on student.id = membership.student_id
    join public.profiles teacher on teacher.id = classroom.teacher_id
    where classroom.teacher_id = p_teacher_id
      and membership.student_id = (select auth.uid())
      and student.role = 'student'::public.app_role and not student.disabled
      and teacher.role = 'teacher'::public.app_role and not teacher.disabled
  );
$teacher_materials$;
revoke all on function private.student_can_read_teacher_materials(uuid) from public, anon;
grant execute on function private.student_can_read_teacher_materials(uuid) to authenticated;

create policy "enrolled students read shared teacher materials"
  on public.teacher_materials for select to authenticated
  using (
    shared_at is not null
    and (select private.student_can_read_teacher_materials(teacher_materials.teacher_id))
  );

create policy "active teachers upload own materials"
  on public.teacher_materials for insert to authenticated
  with check (
    teacher_id = (select auth.uid())
    and storage_path = teacher_id::text || '/' || id::text || '.' || file_extension
    and exists (select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.role = 'teacher'::public.app_role and not p.disabled)
  );

create policy "active teachers share own materials"
  on public.teacher_materials for update to authenticated
  using (
    teacher_id = (select auth.uid())
    and exists (select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.role = 'teacher'::public.app_role and not p.disabled)
  )
  with check (
    teacher_id = (select auth.uid())
    and exists (select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.role = 'teacher'::public.app_role and not p.disabled)
  );

create policy "active teachers delete own materials"
  on public.teacher_materials for delete to authenticated
  using (
    teacher_id = (select auth.uid())
    and exists (select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.role = 'teacher'::public.app_role and not p.disabled)
  );

create or replace function private.touch_teacher_material_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
revoke all on function private.touch_teacher_material_updated_at() from public, anon, authenticated;
create trigger teacher_materials_touch_updated_at
  before update on public.teacher_materials for each row
  execute function private.touch_teacher_material_updated_at();

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'teacher-materials', 'teacher-materials', false, 4194304,
  array['application/pdf', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'text/plain']::text[]
)
on conflict (id) do update set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create policy "teachers upload own classroom materials"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'teacher-materials'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and name ~* '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(pdf|docx|cpp|cc|cxx|h|hpp|txt)$'
    and exists (select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.role = 'teacher'::public.app_role and not p.disabled)
  );

create policy "teachers read their own classroom materials"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'teacher-materials'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and exists (select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.role = 'teacher'::public.app_role and not p.disabled)
  );

create policy "students read shared classroom material objects"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'teacher-materials'
    and exists (
      select 1 from public.teacher_materials m
      where m.storage_path = storage.objects.name
        and m.shared_at is not null
        and (select private.student_can_read_teacher_materials(m.teacher_id))
    )
  );

create policy "teachers remove own classroom materials"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'teacher-materials'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and exists (select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.role = 'teacher'::public.app_role and not p.disabled)
  );
