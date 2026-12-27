-- Two things students asked their browser to remember until now:
--  1. lesson progress: when a student opened and finished a lesson their teacher shared;
--  2. saved programs: the programs written in the Editor, kept with the account.
-- Additive: no existing table, row or function changes. Safe to run twice.

-- ---------------------------------------------------------------------------------------------
-- 1. Lesson progress
-- ---------------------------------------------------------------------------------------------

create table if not exists public.lesson_progress (
  lesson_id uuid not null references public.teacher_lessons (id) on delete cascade,
  student_id uuid not null references public.profiles (id) on delete cascade,
  opened_at timestamptz not null default now(),
  finished_at timestamptz check (finished_at >= opened_at),
  primary key (lesson_id, student_id)
);
comment on table public.lesson_progress is
  'When a student first opened and first finished a shared lesson. Written only by record_lesson_progress; teachers read it through classroom_lesson_progress.';
create index if not exists lesson_progress_student_idx on public.lesson_progress (student_id);

alter table public.lesson_progress enable row level security;
alter table public.lesson_progress force row level security;
revoke all on public.lesson_progress from anon, authenticated;
grant select on public.lesson_progress to authenticated;

-- A teacher never reads this table directly: the function below shows only students who are still
-- enrolled, and only lessons still shared with that classroom.
drop policy if exists "students read own lesson progress" on public.lesson_progress;
create policy "students read own lesson progress"
  on public.lesson_progress for select to authenticated
  using (student_id = (select auth.uid()));

create or replace function private.rpc_record_lesson_progress(p_lesson_id uuid, p_finished boolean)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  perform private.assert_active_student();
  if not private.student_can_read_lesson(p_lesson_id) then
    raise exception 'lesson not found' using errcode = 'P0002';
  end if;
  insert into public.lesson_progress as saved (lesson_id, student_id, finished_at)
  values (p_lesson_id, (select auth.uid()), case when p_finished then now() end)
  on conflict (lesson_id, student_id) do update
    set finished_at = excluded.finished_at
    where saved.finished_at is null and excluded.finished_at is not null;
end;
$$;
revoke all on function private.rpc_record_lesson_progress(uuid, boolean) from public, anon;
grant execute on function private.rpc_record_lesson_progress(uuid, boolean) to authenticated, service_role;

create or replace function public.record_lesson_progress(p_lesson_id uuid, p_finished boolean)
returns void
language sql volatile security invoker set search_path = ''
as $$ select private.rpc_record_lesson_progress($1, $2) $$;
revoke all on function public.record_lesson_progress(uuid, boolean) from public, anon;
grant execute on function public.record_lesson_progress(uuid, boolean) to authenticated, service_role;

create or replace function private.rpc_classroom_lesson_progress(p_classroom_id uuid)
returns table (lesson_id uuid, student_id uuid, opened_at timestamptz, finished_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.assert_active_teacher();
  return query
    select p.lesson_id, p.student_id, p.opened_at, p.finished_at
    from public.teacher_classrooms c
    join public.teacher_classroom_memberships m on m.classroom_id = c.id
    join public.teacher_classroom_lesson_shares s on s.classroom_id = c.id
    join public.lesson_progress p on p.lesson_id = s.lesson_id and p.student_id = m.student_id
    where c.id = p_classroom_id and c.teacher_id = (select auth.uid());
end;
$$;
revoke all on function private.rpc_classroom_lesson_progress(uuid) from public, anon;
grant execute on function private.rpc_classroom_lesson_progress(uuid) to authenticated, service_role;

create or replace function public.classroom_lesson_progress(p_classroom_id uuid)
returns table (lesson_id uuid, student_id uuid, opened_at timestamptz, finished_at timestamptz)
language sql stable security invoker set search_path = ''
as $$ select * from private.rpc_classroom_lesson_progress($1) $$;
revoke all on function public.classroom_lesson_progress(uuid) from public, anon;
grant execute on function public.classroom_lesson_progress(uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------------------------
-- 2. Saved programs
-- ---------------------------------------------------------------------------------------------

-- The limits match src/core/saved-programs.ts and src/core/types.ts.
create table if not exists public.saved_programs (
  user_id uuid not null references public.profiles (id) on delete cascade,
  id text not null check (id ~ '^my:[A-Za-z0-9_-]{1,40}$'),
  title text not null check (char_length(title) between 1 and 80),
  code text not null check (char_length(code) <= 100000),
  -- Goes up by one with every save, so a save made from an older copy is noticed.
  version integer not null default 1 check (version >= 1),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);
comment on table public.saved_programs is
  'Programs a user wrote in the Editor. Private to that user: no teacher or admin policy exists. Written only by save_program and delete_program.';

alter table public.saved_programs enable row level security;
alter table public.saved_programs force row level security;
revoke all on public.saved_programs from anon, authenticated;
grant select on public.saved_programs to authenticated;

-- An account that may use the site: not disabled, and for staff a two-factor session.
create or replace function private.account_active()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and not p.disabled
      and (p.role = 'student'::public.app_role or private.session_is_aal2())
  );
$$;
revoke all on function private.account_active() from public, anon;
grant execute on function private.account_active() to authenticated;

drop policy if exists "users read own saved programs" on public.saved_programs;
create policy "users read own saved programs"
  on public.saved_programs for select to authenticated
  using (user_id = (select auth.uid()) and (select private.account_active()));

-- Saves one program and returns its new version, or null when the account holds a newer copy than
-- the one being saved (p_version is the version the browser last saw, null for a new program).
create or replace function private.rpc_save_program(p_id text, p_title text, p_code text, p_version integer)
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  held integer;
begin
  if not private.account_active() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  -- One save at a time per account, so the limits below cannot be passed by saving in parallel.
  perform pg_advisory_xact_lock(hashtextextended('heaphop-saved-programs:' || me::text, 0));

  select version into held from public.saved_programs where user_id = me and id = p_id;
  if held is not null and held is distinct from p_version then
    return null;
  end if;
  if (select count(*) >= 100 or coalesce(sum(char_length(code)), 0) + char_length(p_code) > 2000000
      from public.saved_programs where user_id = me and id <> p_id) then
    raise exception 'no room for more saved programs' using errcode = 'HH020';
  end if;

  insert into public.saved_programs as saved (user_id, id, title, code)
  values (me, p_id, p_title, p_code)
  on conflict (user_id, id) do update
    set title = excluded.title, code = excluded.code, version = saved.version + 1, updated_at = now()
  returning version into held;
  return held;
end;
$$;
revoke all on function private.rpc_save_program(text, text, text, integer) from public, anon;
grant execute on function private.rpc_save_program(text, text, text, integer) to authenticated, service_role;

create or replace function public.save_program(p_id text, p_title text, p_code text, p_version integer)
returns integer
language sql volatile security invoker set search_path = ''
as $$ select private.rpc_save_program($1, $2, $3, $4) $$;
revoke all on function public.save_program(text, text, text, integer) from public, anon;
grant execute on function public.save_program(text, text, text, integer) to authenticated, service_role;

create or replace function private.rpc_delete_program(p_id text)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if not private.account_active() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  delete from public.saved_programs where user_id = (select auth.uid()) and id = p_id;
end;
$$;
revoke all on function private.rpc_delete_program(text) from public, anon;
grant execute on function private.rpc_delete_program(text) to authenticated, service_role;

create or replace function public.delete_program(p_id text)
returns void
language sql volatile security invoker set search_path = ''
as $$ select private.rpc_delete_program($1) $$;
revoke all on function public.delete_program(text) from public, anon;
grant execute on function public.delete_program(text) to authenticated, service_role;

notify pgrst, 'reload schema';
