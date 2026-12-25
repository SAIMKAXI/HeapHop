-- Module 15: teachers edit what they wrote about their own files, and nothing else
-- (20261225190000_edit_material_details.sql). Runs after module 14, whose classroom and student it uses.

create or replace function pg_temp.act_as(p_user uuid, p_aal text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', p_user::text, true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', p_user, 'role', 'authenticated', 'aal', p_aal)::text, true);
end;
$$;
grant execute on function pg_temp.act_as(uuid, text) to authenticated;

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values ('00000000-0000-0000-0000-000000000000', '15000000-0000-4000-8000-000000000001', 'authenticated', 'authenticated',
  'm15-teacher@teacher-cms.local', '', now(), '{"provider":"email","providers":["email"]}',
  '{"full_name":"Other Teacher","university":"Air University"}', now(), now())
on conflict (id) do nothing;
update public.profiles set role = 'teacher' where id = '15000000-0000-4000-8000-000000000001';

insert into public.teacher_materials (id, teacher_id, title, description, file_name, file_extension, mime_type, storage_path, size_bytes)
values ('15111111-1111-4111-8111-111111111111', 'a1111111-1111-4111-8111-111111111111', 'Wek 1', '', 'week1.cpp', 'cpp', 'text/plain',
  'a1111111-1111-4111-8111-111111111111/15111111-1111-4111-8111-111111111111.cpp', 64);
-- Shared with the student's classroom, so the student can read it but must not change it.
insert into public.teacher_classroom_material_shares (classroom_id, material_id)
select m.classroom_id, '15111111-1111-4111-8111-111111111111' from public.teacher_classroom_memberships m
join public.teacher_classrooms c on c.id = m.classroom_id
where c.teacher_id = 'a1111111-1111-4111-8111-111111111111' limit 1;

do $$
declare col text;
begin
  foreach col in array array['id', 'teacher_id', 'file_name', 'file_extension', 'mime_type', 'storage_path', 'size_bytes', 'shared_at', 'created_at', 'updated_at'] loop
    if has_column_privilege('authenticated', 'public.teacher_materials', col, 'UPDATE') then
      raise exception 'Clients must not change teacher_materials.%', col;
    end if;
  end loop;
  if has_any_column_privilege('anon', 'public.teacher_materials', 'UPDATE') then raise exception 'Visitors must not change files'; end if;
end $$;

begin;
set local role authenticated;
do $$
declare n integer; refused boolean; who record;
begin
  -- Another teacher, a student who can read it, and the owner without two-factor sign-in change nothing.
  for who in select * from (values
    ('15000000-0000-4000-8000-000000000001'::uuid, 'aal2'),
    ('14000000-0000-4000-8000-000000000002'::uuid, 'aal1'),
    ('a1111111-1111-4111-8111-111111111111'::uuid, 'aal1')) as w(id, aal) loop
    perform pg_temp.act_as(who.id, who.aal);
    update public.teacher_materials set title = 'Taken over' where id = '15111111-1111-4111-8111-111111111111';
    get diagnostics n = row_count;
    if n <> 0 then raise exception '% (%) must not edit the file', who.id, who.aal; end if;
  end loop;

  -- The owner can.
  perform pg_temp.act_as('a1111111-1111-4111-8111-111111111111', 'aal2');
  update public.teacher_materials set title = 'Week 1', description = 'Read first.', topic_slug = 'stacks'
  where id = '15111111-1111-4111-8111-111111111111';
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'The owner must be able to edit the file''s details'; end if;

  -- The limits on the columns still hold.
  refused := false;
  begin update public.teacher_materials set title = 'x' where id = '15111111-1111-4111-8111-111111111111';
  exception when check_violation then refused := true; end;
  if not refused then raise exception 'A one-letter title must be refused'; end if;
  refused := false;
  begin update public.teacher_materials set topic_slug = 'cooking' where id = '15111111-1111-4111-8111-111111111111';
  exception when check_violation then refused := true; end;
  if not refused then raise exception 'An unknown Learn module must be refused'; end if;
end $$;
commit;

do $$ begin
  if not exists (select 1 from public.teacher_materials where id = '15111111-1111-4111-8111-111111111111'
    and title = 'Week 1' and description = 'Read first.' and topic_slug = 'stacks' and file_name = 'week1.cpp') then
    raise exception 'Only the edit must be stored';
  end if;
end $$;
