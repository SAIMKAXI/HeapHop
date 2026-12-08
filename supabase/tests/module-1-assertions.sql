-- Module 1 fixtures and security assertions.
-- Executed only against the disposable PostgreSQL CI service.

insert into public.profiles (id, full_name, university, email, role, disabled) values
  ('11111111-1111-4111-8111-111111111111', 'Teacher One', 'HeapHop Test University', 'teacher1@example.test', 'teacher', false),
  ('22222222-2222-4222-8222-222222222222', 'Teacher Two', 'HeapHop Test University', 'teacher2@example.test', 'teacher', false),
  ('33333333-3333-4333-8333-333333333333', 'Student One', 'HeapHop Test University', 'student1@example.test', 'student', false),
  ('44444444-4444-4444-8444-444444444444', 'Admin One', 'HeapHop Test University', 'admin@example.test', 'admin', false),
  ('55555555-5555-4555-8555-555555555555', 'Promoted Teacher', 'HeapHop Test University', 'promoted@example.test', 'student', false),
  ('66666666-6666-4666-8666-666666666666', 'Demoted Teacher', 'HeapHop Test University', 'demoted@example.test', 'teacher', false),
  ('77777777-7777-4777-8777-777777777777', 'Disabled Teacher', 'HeapHop Test University', 'disabled@example.test', 'teacher', true);

-- Promoting a student provisions a workspace.
update public.profiles
set role = 'teacher'::public.app_role
where id = '55555555-5555-4555-8555-555555555555';

-- Demoting a teacher retains their workspace but removes teacher access.
update public.profiles
set role = 'student'::public.app_role
where id = '66666666-6666-4666-8666-666666666666';

do $$
declare
  workspace_count integer;
  distinct_owner_count integer;
  rls_enabled boolean;
begin
  select count(*) into workspace_count from public.teacher_workspaces;
  select count(distinct teacher_id) into distinct_owner_count from public.teacher_workspaces;
  select c.relrowsecurity
    into rls_enabled
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public'
     and c.relname = 'teacher_workspaces';

  if workspace_count <> 5 then
    raise exception 'Expected 5 workspaces (including retained demoted/disabled workspaces), found %', workspace_count;
  end if;
  if distinct_owner_count <> workspace_count then
    raise exception 'Workspace ownership is not one-to-one';
  end if;
  if rls_enabled is distinct from true then
    raise exception 'Row Level Security is not enabled on teacher_workspaces';
  end if;
  if has_table_privilege('authenticated', 'public.teacher_workspaces', 'INSERT')
     or has_table_privilege('authenticated', 'public.teacher_workspaces', 'UPDATE')
     or has_table_privilege('authenticated', 'public.teacher_workspaces', 'DELETE') then
    raise exception 'Authenticated clients must not mutate workspace rows directly';
  end if;
  if has_table_privilege('anon', 'public.teacher_workspaces', 'SELECT') then
    raise exception 'Anonymous users must not be able to read teacher workspaces';
  end if;
  if has_column_privilege('authenticated', 'public.profiles', 'role', 'UPDATE') then
    raise exception 'Authenticated clients must not update their own application role';
  end if;
end;
$$;

-- Active Teacher One can see exactly their own workspace.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', true);
do $$
declare
  visible_count integer;
  matching_owner_count integer;
begin
  select count(*),
         count(*) filter (where teacher_id = '11111111-1111-4111-8111-111111111111'::uuid)
    into visible_count, matching_owner_count
    from public.teacher_workspaces;
  if visible_count <> 1 or matching_owner_count <> 1 then
    raise exception 'Teacher One must see only their own workspace';
  end if;
end;
$$;
rollback;

-- Active Teacher Two sees only their own workspace.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', '22222222-2222-4222-8222-222222222222', true);
do $$
declare visible_count integer;
begin
  select count(*) into visible_count from public.teacher_workspaces;
  if visible_count <> 1 then
    raise exception 'Teacher Two must see exactly one workspace';
  end if;
end;
$$;
rollback;

-- A regular student sees no teacher workspaces.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', '33333333-3333-4333-8333-333333333333', true);
do $$
declare visible_count integer;
begin
  select count(*) into visible_count from public.teacher_workspaces;
  if visible_count <> 0 then
    raise exception 'Students must not see teacher workspaces';
  end if;
end;
$$;
rollback;

-- A developer admin can inspect workspace metadata for administration.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', '44444444-4444-4444-8444-444444444444', true);
do $$
declare visible_count integer;
begin
  select count(*) into visible_count from public.teacher_workspaces;
  if visible_count <> 5 then
    raise exception 'Active admin must see all 5 teacher workspaces';
  end if;
end;
$$;
rollback;

-- Disabled and demoted teachers retain their workspace data but cannot read it.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', '66666666-6666-4666-8666-666666666666', true);
do $$
declare visible_count integer;
begin
  select count(*) into visible_count from public.teacher_workspaces;
  if visible_count <> 0 then
    raise exception 'Demoted teacher must not read their retained workspace';
  end if;
end;
$$;
rollback;

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', '77777777-7777-4777-8777-777777777777', true);
do $$
declare visible_count integer;
begin
  select count(*) into visible_count from public.teacher_workspaces;
  if visible_count <> 0 then
    raise exception 'Disabled teacher must not read their workspace';
  end if;
end;
$$;
rollback;

-- A repeat role update must not create a duplicate workspace.
update public.profiles
set role = 'teacher'::public.app_role
where id = '55555555-5555-4555-8555-555555555555';

do $$
declare workspace_count integer;
begin
  select count(*) into workspace_count
  from public.teacher_workspaces
  where teacher_id = '55555555-5555-4555-8555-555555555555';
  if workspace_count <> 1 then
    raise exception 'Re-promotion must reuse the existing workspace';
  end if;
end;
$$;

select 'Module 1 PostgreSQL/RLS assertions passed' as test_result;
