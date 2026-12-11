-- Module 4 isolation tests run only against a disposable local Supabase stack.
-- The fixtures below are synthetic and do not use data from any hosted project.

do $$
declare rls_enabled boolean; rls_forced boolean;
begin
  if to_regclass('public.teacher_lessons') is null then raise exception 'teacher_lessons is missing'; end if;
  select c.relrowsecurity, c.relforcerowsecurity into rls_enabled, rls_forced
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relname = 'teacher_lessons';
  if rls_enabled is distinct from true or rls_forced is distinct from true then
    raise exception 'RLS must be enabled and forced on teacher_lessons';
  end if;
  if has_table_privilege('anon', 'public.teacher_lessons', 'SELECT')
     or has_table_privilege('anon', 'public.teacher_lessons', 'INSERT')
     or has_table_privilege('anon', 'public.teacher_lessons', 'UPDATE')
     or has_table_privilege('anon', 'public.teacher_lessons', 'DELETE') then
    raise exception 'Anonymous users must not access teacher_lessons';
  end if;
  if has_column_privilege('authenticated', 'public.teacher_lessons', 'teacher_id', 'UPDATE')
     or has_column_privilege('authenticated', 'public.teacher_lessons', 'created_at', 'UPDATE')
     or has_column_privilege('authenticated', 'public.teacher_lessons', 'updated_at', 'UPDATE') then
    raise exception 'Authenticated clients must not change lesson ownership or timestamps';
  end if;
  if not exists (
    select 1 from pg_policies where schemaname = 'public'
      and tablename = 'teacher_lessons' and policyname = 'active teachers read own lesson drafts' and cmd = 'SELECT'
  ) then raise exception 'Owner-only lesson read policy is missing'; end if;
end;
$$;

-- Create disposable Auth users; the existing Auth trigger creates their profiles.
insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'a1111111-1111-4111-8111-111111111111', 'authenticated', 'authenticated', 'teacher-a@teacher-cms.local', '', now(), '{"provider":"email","providers":["email"]}', '{"full_name":"Teacher A","university":"Air University"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'b2222222-2222-4222-8222-222222222222', 'authenticated', 'authenticated', 'teacher-b@teacher-cms.local', '', now(), '{"provider":"email","providers":["email"]}', '{"full_name":"Teacher B","university":"Air University"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'c3333333-3333-4333-8333-333333333333', 'authenticated', 'authenticated', 'student@teacher-cms.local', '', now(), '{"provider":"email","providers":["email"]}', '{"full_name":"Student","university":"Air University"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'd4444444-4444-4444-8444-444444444444', 'authenticated', 'authenticated', 'disabled@teacher-cms.local', '', now(), '{"provider":"email","providers":["email"]}', '{"full_name":"Disabled Teacher","university":"Air University"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'e5555555-5555-4555-8555-555555555555', 'authenticated', 'authenticated', 'demoted@teacher-cms.local', '', now(), '{"provider":"email","providers":["email"]}', '{"full_name":"Demoted Teacher","university":"Air University"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'f6666666-6666-4666-8666-666666666666', 'authenticated', 'authenticated', 'admin@teacher-cms.local', '', now(), '{"provider":"email","providers":["email"]}', '{"full_name":"Admin","university":"Air University"}', now(), now());

update public.profiles set role = 'teacher'::public.app_role
 where id in ('a1111111-1111-4111-8111-111111111111','b2222222-2222-4222-8222-222222222222','d4444444-4444-4444-8444-444444444444','e5555555-5555-4555-8555-555555555555');
update public.profiles set disabled = true where id = 'd4444444-4444-4444-8444-444444444444';
update public.profiles set role = 'student'::public.app_role where id = 'e5555555-5555-4555-8555-555555555555';
update public.profiles set role = 'admin'::public.app_role where id = 'f6666666-6666-4666-8666-666666666666';

insert into public.teacher_lessons (teacher_id, title, topic, code) values
  ('a1111111-1111-4111-8111-111111111111', 'Teacher A private lesson', 'lists', 'int main() { return 0; }'),
  ('b2222222-2222-4222-8222-222222222222', 'Teacher B private lesson', 'graphs', 'int main() { return 0; }'),
  ('d4444444-4444-4444-8444-444444444444', 'Disabled teacher lesson', 'sorting', 'int main() { return 0; }'),
  ('e5555555-5555-4555-8555-555555555555', 'Demoted teacher lesson', 'bst', 'int main() { return 0; }');

-- Teacher A sees exactly their own row.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'a1111111-1111-4111-8111-111111111111', true);
select set_config('request.jwt.claims', '{"sub":"a1111111-1111-4111-8111-111111111111","role":"authenticated","aal":"aal2"}', true);
do $$ declare visible integer; begin
  select count(*) into visible from public.teacher_lessons;
  if visible <> 1 or not exists (select 1 from public.teacher_lessons where title = 'Teacher A private lesson') then
    raise exception 'Teacher A must see exactly their own lesson';
  end if;
end $$;
rollback;

-- Teacher B sees exactly their own row.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'b2222222-2222-4222-8222-222222222222', true);
select set_config('request.jwt.claims', '{"sub":"b2222222-2222-4222-8222-222222222222","role":"authenticated","aal":"aal2"}', true);
do $$ declare visible integer; begin
  select count(*) into visible from public.teacher_lessons;
  if visible <> 1 or not exists (select 1 from public.teacher_lessons where title = 'Teacher B private lesson') then
    raise exception 'Teacher B must see exactly their own lesson';
  end if;
end $$;
rollback;

-- A student sees no draft.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'c3333333-3333-4333-8333-333333333333', true);
select set_config('request.jwt.claims', '{"sub":"c3333333-3333-4333-8333-333333333333","role":"authenticated","aal":"aal2"}', true);
do $$ declare visible integer; begin
  select count(*) into visible from public.teacher_lessons;
  if visible <> 0 then raise exception 'Students must not see teacher drafts'; end if;
end $$;
rollback;

-- Admins do not get an implicit read exception for private lesson contents.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'f6666666-6666-4666-8666-666666666666', true);
select set_config('request.jwt.claims', '{"sub":"f6666666-6666-4666-8666-666666666666","role":"authenticated","aal":"aal2"}', true);
do $$ declare visible integer; begin
  select count(*) into visible from public.teacher_lessons;
  if visible <> 0 then raise exception 'Admins must not see private lesson contents'; end if;
end $$;
rollback;

-- Disabled and demoted teacher accounts cannot read their retained rows.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'd4444444-4444-4444-8444-444444444444', true);
select set_config('request.jwt.claims', '{"sub":"d4444444-4444-4444-8444-444444444444","role":"authenticated","aal":"aal2"}', true);
do $$ declare visible integer; begin
  select count(*) into visible from public.teacher_lessons;
  if visible <> 0 then raise exception 'Disabled teachers must not see drafts'; end if;
end $$;
rollback;

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'e5555555-5555-4555-8555-555555555555', true);
select set_config('request.jwt.claims', '{"sub":"e5555555-5555-4555-8555-555555555555","role":"authenticated","aal":"aal2"}', true);
do $$ declare visible integer; begin
  select count(*) into visible from public.teacher_lessons;
  if visible <> 0 then raise exception 'Demoted teachers must not see drafts'; end if;
end $$;
rollback;

-- Active teachers cannot insert a row for another owner.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'a1111111-1111-4111-8111-111111111111', true);
select set_config('request.jwt.claims', '{"sub":"a1111111-1111-4111-8111-111111111111","role":"authenticated","aal":"aal2"}', true);
do $$
declare blocked boolean := false;
begin
  begin
    insert into public.teacher_lessons (teacher_id, title, topic, code)
    values ('b2222222-2222-4222-8222-222222222222', 'Cross-tenant attempt', 'lists', 'int main() {}');
  exception when insufficient_privilege then blocked := true;
  end;
  if not blocked then raise exception 'RLS should block cross-teacher inserts'; end if;
end;
$$;
rollback;

-- A student cannot create a teacher draft, even when supplying their own user id.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'c3333333-3333-4333-8333-333333333333', true);
select set_config('request.jwt.claims', '{"sub":"c3333333-3333-4333-8333-333333333333","role":"authenticated","aal":"aal2"}', true);
do $$
declare blocked boolean := false;
begin
  begin
    insert into public.teacher_lessons (teacher_id, title, topic, code)
    values ('c3333333-3333-4333-8333-333333333333', 'Student draft attempt', 'lists', 'int main() {}');
  exception when insufficient_privilege then blocked := true;
  end;
  if not blocked then raise exception 'Students must not create teacher drafts'; end if;
end;
$$;
rollback;

-- A different teacher cannot update or delete another teacher's draft.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'b2222222-2222-4222-8222-222222222222', true);
select set_config('request.jwt.claims', '{"sub":"b2222222-2222-4222-8222-222222222222","role":"authenticated","aal":"aal2"}', true);
do $$
declare changed integer;
begin
  update public.teacher_lessons set title = 'Cross-teacher edit'
   where title = 'Teacher A private lesson';
  get diagnostics changed = row_count;
  if changed <> 0 then raise exception 'Cross-teacher update must affect zero rows'; end if;

  delete from public.teacher_lessons where title = 'Teacher A private lesson';
  get diagnostics changed = row_count;
  if changed <> 0 then raise exception 'Cross-teacher delete must affect zero rows'; end if;
end;
$$;
rollback;

-- Anonymous requests have no table privileges at all.
do $$
begin
  if has_table_privilege('anon', 'public.teacher_lessons', 'SELECT')
     or has_table_privilege('anon', 'public.teacher_lessons', 'INSERT')
     or has_table_privilege('anon', 'public.teacher_lessons', 'UPDATE')
     or has_table_privilege('anon', 'public.teacher_lessons', 'DELETE') then
    raise exception 'Anonymous users must not access teacher lesson data';
  end if;
end;
$$;

select 'Module 7 teacher CMS security assertions passed' as test_result;
