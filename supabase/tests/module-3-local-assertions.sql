-- These assertions run only against a disposable local Supabase stack in CI.
-- They confirm that the complete migration chain installs the teacher CMS boundary.

do $$
declare
  rls_enabled boolean;
begin
  if not exists (
    select 1
    from pg_type t
    join pg_enum e on e.enumtypid = t.oid
    join pg_namespace n on n.oid = t.typnamespace
    where n.nspname = 'public'
      and t.typname = 'app_role'
      and e.enumlabel = 'teacher'
  ) then
    raise exception 'The teacher application role is missing';
  end if;

  if to_regclass('public.teacher_workspaces') is null then
    raise exception 'The teacher_workspaces table is missing';
  end if;

  select c.relrowsecurity
    into rls_enabled
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public'
     and c.relname = 'teacher_workspaces';

  if rls_enabled is distinct from true then
    raise exception 'RLS must be enabled on teacher_workspaces';
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'teacher_workspaces'
      and policyname = 'teachers read own active workspace'
      and cmd = 'SELECT'
  ) then
    raise exception 'The owner-only teacher workspace read policy is missing';
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'teacher_workspaces'
      and policyname = 'admins read all teacher workspaces'
      and cmd = 'SELECT'
  ) then
    raise exception 'The admin workspace metadata policy is missing';
  end if;

  if not exists (
    select 1
    from pg_trigger tr
    join pg_class c on c.oid = tr.tgrelid
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relname = 'profiles'
      and tr.tgname = 'profiles_provision_teacher_workspace'
      and not tr.tgisinternal
  ) then
    raise exception 'The automatic teacher workspace provisioning trigger is missing';
  end if;

  if has_table_privilege('authenticated', 'public.teacher_workspaces', 'INSERT')
     or has_table_privilege('authenticated', 'public.teacher_workspaces', 'UPDATE')
     or has_table_privilege('authenticated', 'public.teacher_workspaces', 'DELETE') then
    raise exception 'Authenticated users must not mutate teacher workspace rows directly';
  end if;

  if has_table_privilege('anon', 'public.teacher_workspaces', 'SELECT') then
    raise exception 'Anonymous users must not read teacher workspaces';
  end if;
end;
$$;

select 'Local Supabase migration and teacher CMS security assertions passed' as test_result;
