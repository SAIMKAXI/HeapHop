-- Module 9: private material metadata and explicit classroom-sharing assertions.
do $$
declare rls_enabled boolean; rls_forced boolean; bucket_public boolean; bucket_limit bigint;
begin
  if to_regclass('public.teacher_materials') is null then raise exception 'teacher_materials is missing'; end if;
  select c.relrowsecurity, c.relforcerowsecurity into rls_enabled, rls_forced
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relname = 'teacher_materials';
  if rls_enabled is distinct from true or rls_forced is distinct from true then
    raise exception 'RLS must be enabled and forced on teacher_materials';
  end if;
  if has_table_privilege('anon', 'public.teacher_materials', 'SELECT')
     or has_table_privilege('anon', 'public.teacher_materials', 'INSERT')
     or has_table_privilege('anon', 'public.teacher_materials', 'UPDATE')
     or has_table_privilege('anon', 'public.teacher_materials', 'DELETE') then
    raise exception 'Anonymous users must not access teacher materials';
  end if;
  if has_column_privilege('authenticated', 'public.teacher_materials', 'teacher_id', 'UPDATE')
     or has_column_privilege('authenticated', 'public.teacher_materials', 'storage_path', 'UPDATE')
     or has_column_privilege('authenticated', 'public.teacher_materials', 'file_name', 'UPDATE')
     or has_column_privilege('authenticated', 'public.teacher_materials', 'created_at', 'UPDATE') then
    raise exception 'Material ownership, file identity and timestamps must be immutable to clients';
  end if;
  if has_column_privilege('authenticated', 'public.teacher_materials', 'shared_at', 'UPDATE') then
    raise exception 'shared_at is derived; sharing must go through the per-classroom RPC';
  end if;
  select b.public, b.file_size_limit into bucket_public, bucket_limit
    from storage.buckets b where b.id = 'teacher-materials';
  if bucket_public is distinct from false or bucket_limit is distinct from 10485760 then
    raise exception 'Teacher materials bucket must be private and capped at 10 MiB';
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'teachers upload own classroom materials' and cmd = 'INSERT')
     or not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'teachers read their own classroom materials' and cmd = 'SELECT')
     or not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'students read shared classroom material objects' and cmd = 'SELECT')
     or not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'teachers remove own classroom materials' and cmd = 'DELETE') then
    raise exception 'Storage object isolation policies are missing';
  end if;
end;
$$;

-- Module 8's final removal assertion leaves the student unenrolled.
-- Recreate this module's own enrollment fixture instead of depending on prior test state.
insert into public.teacher_classroom_memberships (classroom_id, student_id)
select classroom.id, 'c3333333-3333-4333-8333-333333333333'
from public.teacher_classrooms classroom
where classroom.teacher_id = 'a1111111-1111-4111-8111-111111111111'
on conflict (classroom_id, student_id) do nothing;

insert into public.teacher_materials (
  id, teacher_id, title, description, file_name, file_extension, mime_type, storage_path, size_bytes, shared_at
) values
  ('11111111-1111-4111-8111-111111111111', 'a1111111-1111-4111-8111-111111111111',
   'Teacher A shared handout', 'Shared with enrolled students.', 'handout.pdf', 'pdf', 'application/pdf',
   'a1111111-1111-4111-8111-111111111111/11111111-1111-4111-8111-111111111111.pdf', 128, now()),
  ('11222222-2222-4222-8222-222222222222', 'a1111111-1111-4111-8111-111111111111',
   'Teacher A private source', '', 'example.cpp', 'cpp', 'text/plain',
   'a1111111-1111-4111-8111-111111111111/11222222-2222-4222-8222-222222222222.cpp', 64, null),
  ('22111111-1111-4111-8111-111111111111', 'b2222222-2222-4222-8222-222222222222',
   'Teacher B private manual', '', 'manual.docx', 'docx',
   'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
   'b2222222-2222-4222-8222-222222222222/22111111-1111-4111-8111-111111111111.docx', 256, null);

-- Sharing is per classroom: the handout is shared with Teacher A's classroom.
insert into public.teacher_classroom_material_shares (classroom_id, material_id)
select classroom.id, '11111111-1111-4111-8111-111111111111'
from public.teacher_classrooms classroom
where classroom.teacher_id = 'a1111111-1111-4111-8111-111111111111';

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'a1111111-1111-4111-8111-111111111111', true);
select set_config('request.jwt.claims', '{"sub":"a1111111-1111-4111-8111-111111111111","role":"authenticated","aal":"aal2"}', true);
do $$ declare n integer; begin
  select count(*) into n from public.teacher_materials;
  if n <> 2 then raise exception 'Teacher A must see both own private and shared materials'; end if;
end $$;
commit;

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'b2222222-2222-4222-8222-222222222222', true);
select set_config('request.jwt.claims', '{"sub":"b2222222-2222-4222-8222-222222222222","role":"authenticated","aal":"aal2"}', true);
do $$ declare n integer; begin
  select count(*) into n from public.teacher_materials;
  if n <> 1 then raise exception 'Teacher B must see only their own materials'; end if;
end $$;
commit;

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'c3333333-3333-4333-8333-333333333333', true);
select set_config('request.jwt.claims', '{"sub":"c3333333-3333-4333-8333-333333333333","role":"authenticated","aal":"aal2"}', true);
do $$ declare n integer; begin
  select count(*) into n from public.teacher_materials;
  if n <> 1 or not exists (select 1 from public.teacher_materials where id = '11111111-1111-4111-8111-111111111111') then
    raise exception 'Student must see only explicitly shared Teacher A material'; end if;
end $$;
commit;

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'f6666666-6666-4666-8666-666666666666', true);
select set_config('request.jwt.claims', '{"sub":"f6666666-6666-4666-8666-666666666666","role":"authenticated","aal":"aal2"}', true);
do $$ declare n integer; begin
  select count(*) into n from public.teacher_materials;
  if n <> 0 then raise exception 'Admin must not see teacher material contents'; end if;
end $$;
commit;

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'd4444444-4444-4444-8444-444444444444', true);
select set_config('request.jwt.claims', '{"sub":"d4444444-4444-4444-8444-444444444444","role":"authenticated","aal":"aal2"}', true);
do $$ declare n integer; begin
  select count(*) into n from public.teacher_materials;
  if n <> 0 then raise exception 'Disabled teacher must not see stored materials'; end if;
end $$;
commit;

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'a1111111-1111-4111-8111-111111111111', true);
select set_config('request.jwt.claims', '{"sub":"a1111111-1111-4111-8111-111111111111","role":"authenticated","aal":"aal2"}', true);
select public.set_classroom_material_share('11111111-1111-4111-8111-111111111111', c.id, false)
from public.teacher_classrooms c;
commit;

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'c3333333-3333-4333-8333-333333333333', true);
select set_config('request.jwt.claims', '{"sub":"c3333333-3333-4333-8333-333333333333","role":"authenticated","aal":"aal2"}', true);
do $$ declare n integer; begin
  select count(*) into n from public.teacher_materials;
  if n <> 0 then raise exception 'Unsharing must revoke student material access'; end if;
end $$;
commit;

-- An enrolled student loses shared material access when its teacher is disabled,
-- matching the lesson and classroom revocation guarantees from Module 8.
update public.profiles set disabled = true
where id = 'a1111111-1111-4111-8111-111111111111';
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'c3333333-3333-4333-8333-333333333333', true);
select set_config('request.jwt.claims', '{"sub":"c3333333-3333-4333-8333-333333333333","role":"authenticated","aal":"aal2"}', true);
do $$
declare n integer;
begin
  select count(*) into n from public.teacher_materials;
  if n <> 0 then raise exception 'Disabled teacher shared materials must be hidden from students'; end if;
  if exists (select 1 from public.teacher_materials m
             where m.teacher_id = 'a1111111-1111-4111-8111-111111111111' and private.student_can_read_material(m.id)) then
    raise exception 'Disabled teacher storage objects must not be readable by enrolled students';
  end if;
end
$$;
commit;
update public.profiles set disabled = false
where id = 'a1111111-1111-4111-8111-111111111111';

select 'Module 9 private material assertions passed' as test_result;
