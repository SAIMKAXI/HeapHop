-- Minimal Supabase-compatible PostgreSQL harness for Module 1.
-- Runs only against the disposable PostgreSQL service in GitHub Actions.
-- It does not connect to or modify the hosted HeapHop Supabase project.

create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;

create schema auth;
create function auth.uid()
returns uuid
language sql
stable
as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
$$;
grant usage on schema auth to authenticated;
grant execute on function auth.uid() to authenticated;

create schema private;
revoke all on schema private from public, anon, authenticated;
grant usage on schema private to authenticated;

create type public.app_role as enum ('student', 'admin');

create table public.profiles (
  id uuid primary key,
  full_name text not null,
  university text not null,
  email text not null,
  role public.app_role not null default 'student',
  disabled boolean not null default false,
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;
alter table public.profiles force row level security;

revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
grant update (full_name, university) on public.profiles to authenticated;

create function private.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = (select auth.uid())
      and p.role = 'admin'::public.app_role
      and not p.disabled
  );
$$;
revoke all on function private.is_admin() from public, anon;
grant execute on function private.is_admin() to authenticated;

create policy "read own profile"
  on public.profiles for select to authenticated
  using (id = (select auth.uid()));

create policy "admins read all profiles"
  on public.profiles for select to authenticated
  using ((select private.is_admin()));

grant usage on schema public to anon, authenticated;
