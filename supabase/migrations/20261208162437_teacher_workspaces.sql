-- Module 1: one private workspace per teacher.
--
-- Workspaces are provisioned automatically when a profile is created or promoted
-- to the teacher role. A demoted teacher keeps the workspace so future content
-- retention is possible; the RLS policy denies access while the profile is not
-- an active teacher.
--
-- This table intentionally stores only workspace identity/ownership. Uploaded
-- assets and lessons are introduced in later CMS modules.

create table public.teacher_workspaces (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null unique
    references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now()
);

comment on table public.teacher_workspaces is
  'Private one-to-one CMS workspace for each teacher account.';
comment on column public.teacher_workspaces.teacher_id is
  'The owning teacher profile. One workspace per teacher.';

alter table public.teacher_workspaces enable row level security;

-- The workspace is provisioned by a private trigger, not by browser clients.
-- Authenticated users receive read-only access, filtered by RLS below.
revoke all on public.teacher_workspaces from anon, authenticated;
grant select on public.teacher_workspaces to authenticated;

create policy "teachers read own active workspace"
  on public.teacher_workspaces
  for select
  to authenticated
  using (
    teacher_id = (select auth.uid())
    and exists (
      select 1
      from public.profiles p
      where p.id = (select auth.uid())
        and p.role = 'teacher'::public.app_role
        and not p.disabled
    )
  );

create policy "admins read all teacher workspaces"
  on public.teacher_workspaces
  for select
  to authenticated
  using ((select private.is_admin()));

-- The trigger runs with the migration owner privileges so it can insert the
-- workspace while client roles remain unable to create or alter workspace rows.
create or replace function private.ensure_teacher_workspace()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.role = 'teacher'::public.app_role then
    insert into public.teacher_workspaces (teacher_id)
    values (new.id)
    on conflict (teacher_id) do nothing;
  end if;

  return new;
end;
$$;

revoke all on function private.ensure_teacher_workspace() from public, anon, authenticated;

create trigger profiles_provision_teacher_workspace
  after insert or update of role
  on public.profiles
  for each row
  execute function private.ensure_teacher_workspace();

-- Safe backfill for any teacher profiles that may exist when this migration
-- is deployed. The unique constraint makes the operation idempotent.
insert into public.teacher_workspaces (teacher_id)
select p.id
from public.profiles p
where p.role = 'teacher'::public.app_role
on conflict (teacher_id) do nothing;
