-- Classroom governance, adapted from Google Classroom's admin/teacher/student model.
--
--  1. Staff two-factor sessions: teacher CMS policies and every admin check require an aal2 JWT.
--  2. Up to five active classrooms per teacher (archived classrooms do not count).
--  3. Join codes may expire; a valid code creates a pending join request that the teacher
--     approves or rejects, so a leaked code alone admits nobody.
--  4. Archiving freezes a classroom: no joins, no approvals and no sharing changes. Students keep
--     read-only access to what was already shared with that classroom.
--  5. Lessons and files are shared per classroom instead of with "the" classroom.
--     teacher_lessons.shared_at / teacher_materials.shared_at remain as a derived
--     "shared with at least one classroom" timestamp maintained by triggers.
--  6. An admin-only audit log with one-year retention.
--  7. Service-role helpers that transfer a departing teacher's classrooms, lessons and files
--     to another active teacher before the account is deleted.
--
-- All changes are additive or replace function/policy bodies. No existing rows are deleted.

-- ---------------------------------------------------------------------------------------------
-- 1. Staff sessions must be aal2
-- ---------------------------------------------------------------------------------------------

create or replace function private.session_is_aal2()
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce(auth.jwt() ->> 'aal', '') = 'aal2';
$$;
revoke all on function private.session_is_aal2() from public, anon;
grant execute on function private.session_is_aal2() to authenticated;

-- Every teacher-owned table policy, Storage policy and teacher RPC already calls this gate.
-- It now also requires a two-factor (aal2) session, so the database enforces staff 2FA even
-- if the web app's own redirect were bypassed.
create or replace function private.teacher_password_ready()
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce(auth.jwt() -> 'app_metadata' ->> 'must_change_password', 'false') <> 'true'
    and coalesce(auth.jwt() ->> 'aal', '') = 'aal2';
$$;
comment on function private.teacher_password_ready() is
  'True when the caller has replaced the admin-issued initial password and holds an aal2 (two-factor) session.';

create or replace function private.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid())
      and p.role = 'admin'::public.app_role
      and not p.disabled
  )
  and coalesce(auth.jwt() ->> 'aal', '') = 'aal2';
$$;
comment on function private.is_admin() is
  'True for an active admin profile holding an aal2 (two-factor) session.';

create or replace function private.assert_active_teacher()
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (select private.teacher_password_ready()) then
    raise exception 'change your initial password and sign in with two-factor authentication first'
      using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid())
      and p.role = 'teacher'::public.app_role
      and not p.disabled
  ) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
end;
$$;
revoke all on function private.assert_active_teacher() from public, anon;
grant execute on function private.assert_active_teacher() to authenticated;

create or replace function private.assert_active_student()
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid())
      and p.role = 'student'::public.app_role
      and not p.disabled
  ) then
    raise exception 'only active students may do this' using errcode = '42501';
  end if;
end;
$$;
revoke all on function private.assert_active_student() from public, anon;
grant execute on function private.assert_active_student() to authenticated;

-- ---------------------------------------------------------------------------------------------
-- 2. Several classrooms per teacher, expiring codes and archiving
-- ---------------------------------------------------------------------------------------------

alter table public.teacher_classrooms drop constraint if exists teacher_classrooms_teacher_id_key;
alter table public.teacher_classrooms
  add column if not exists archived_at timestamptz,
  add column if not exists join_code_expires_at timestamptz;
create index if not exists teacher_classrooms_teacher_created_idx
  on public.teacher_classrooms (teacher_id, created_at);
comment on column public.teacher_classrooms.archived_at is
  'Set when the teacher archives the classroom. Archived classrooms accept no joins or sharing changes.';
comment on column public.teacher_classrooms.join_code_expires_at is
  'When the current join code stops working. Null means the code does not expire.';
-- Enrolled students may see whether a classroom is archived; codes and expiry stay private.
grant select (archived_at) on public.teacher_classrooms to authenticated;

-- The workspace trigger previously relied on a one-classroom unique constraint.
create or replace function private.ensure_teacher_classroom()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.teacher_classrooms c where c.teacher_id = new.teacher_id) then
    insert into public.teacher_classrooms (teacher_id) values (new.teacher_id);
  end if;
  return new;
end;
$$;
revoke all on function private.ensure_teacher_classroom() from public, anon, authenticated;

create or replace function private.enforce_active_classroom_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.archived_at is null and (tg_op = 'INSERT' or old.archived_at is not null) then
    perform pg_advisory_xact_lock(hashtextextended('heaphop-classroom-limit:' || new.teacher_id::text, 0));
    if (select count(*) from public.teacher_classrooms c
        where c.teacher_id = new.teacher_id and c.archived_at is null and c.id <> new.id) >= 5 then
      raise exception 'a teacher can have at most 5 active classrooms' using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function private.enforce_active_classroom_limit() from public, anon, authenticated;
drop trigger if exists teacher_classrooms_active_limit on public.teacher_classrooms;
create trigger teacher_classrooms_active_limit
  before insert or update of archived_at on public.teacher_classrooms
  for each row execute function private.enforce_active_classroom_limit();

create or replace function private.new_join_code()
returns text
language sql
volatile
set search_path = ''
as $$
  select upper(substr(encode(extensions.gen_random_bytes(8), 'hex'), 1, 10));
$$;
revoke all on function private.new_join_code() from public, anon, authenticated;

create or replace function private.code_expiry(p_days integer)
returns timestamptz
language plpgsql
stable
set search_path = ''
as $$
begin
  if p_days is null or p_days = 0 then
    return null;
  end if;
  if p_days not in (1, 7, 14, 30) then
    raise exception 'join codes can expire after 1, 7, 14 or 30 days, or never' using errcode = '22023';
  end if;
  return now() + make_interval(days => p_days);
end;
$$;
revoke all on function private.code_expiry(integer) from public, anon, authenticated;

create or replace function private.clean_classroom_name(p_name text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  cleaned text := regexp_replace(btrim(coalesce(p_name, '')), '\s+', ' ', 'g');
begin
  if char_length(cleaned) not between 2 and 80 or cleaned ~ '[[:cntrl:]]' then
    raise exception 'classroom names must be 2 to 80 characters' using errcode = '22023';
  end if;
  return cleaned;
end;
$$;
revoke all on function private.clean_classroom_name(text) from public, anon, authenticated;

-- Locks and returns a classroom the caller owns, or raises.
create or replace function private.owned_classroom(p_classroom_id uuid, p_require_active boolean)
returns public.teacher_classrooms
language plpgsql
security definer
set search_path = ''
as $$
declare
  found_classroom public.teacher_classrooms;
begin
  perform private.assert_active_teacher();
  select * into found_classroom from public.teacher_classrooms c
  where c.id = p_classroom_id and c.teacher_id = (select auth.uid())
  for update;
  if found_classroom.id is null then
    raise exception 'classroom not found' using errcode = 'P0002';
  end if;
  if p_require_active and found_classroom.archived_at is not null then
    raise exception 'this classroom is archived and read-only' using errcode = '55000';
  end if;
  return found_classroom;
end;
$$;
revoke all on function private.owned_classroom(uuid, boolean) from public, anon, authenticated;

create or replace function public.teacher_classrooms_overview()
returns table (
  classroom_id uuid,
  name text,
  join_code text,
  join_code_expires_at timestamptz,
  archived_at timestamptz,
  created_at timestamptz,
  member_count bigint,
  pending_count bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.assert_active_teacher();
  return query
    select c.id, c.name, c.join_code, c.join_code_expires_at, c.archived_at, c.created_at,
      (select count(*) from public.teacher_classroom_memberships m where m.classroom_id = c.id),
      (select count(*) from public.teacher_classroom_join_requests r where r.classroom_id = c.id)
    from public.teacher_classrooms c
    where c.teacher_id = (select auth.uid())
    order by (c.archived_at is not null), c.created_at;
end;
$$;

create or replace function public.create_teacher_classroom(p_name text, p_expiry_days integer)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  created uuid;
begin
  perform private.assert_active_teacher();
  insert into public.teacher_classrooms (teacher_id, name, join_code, join_code_expires_at)
  values ((select auth.uid()), private.clean_classroom_name(p_name), private.new_join_code(), private.code_expiry(p_expiry_days))
  returning id into created;
  return created;
end;
$$;

create or replace function public.rename_teacher_classroom(p_classroom_id uuid, p_name text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.owned_classroom(p_classroom_id, false);
  update public.teacher_classrooms set name = private.clean_classroom_name(p_name) where id = p_classroom_id;
end;
$$;

create or replace function public.rotate_teacher_classroom_code(p_classroom_id uuid, p_expiry_days integer)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  result text;
begin
  perform private.owned_classroom(p_classroom_id, true);
  update public.teacher_classrooms
  set join_code = private.new_join_code(), join_code_expires_at = private.code_expiry(p_expiry_days)
  where id = p_classroom_id
  returning join_code into result;
  return result;
end;
$$;

create or replace function public.set_teacher_classroom_archived(p_classroom_id uuid, p_archived boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  classroom public.teacher_classrooms;
  dropped integer;
begin
  classroom := private.owned_classroom(p_classroom_id, false);
  if p_archived and classroom.archived_at is null then
    -- Pending requests can never be approved in an archived classroom.
    delete from public.teacher_classroom_join_requests where classroom_id = p_classroom_id;
    get diagnostics dropped = row_count;
    update public.teacher_classrooms set archived_at = now() where id = p_classroom_id;
    if dropped > 0 then
      perform private.write_audit('classroom.requests_dropped', 'classroom', p_classroom_id,
        jsonb_build_object('count', dropped, 'reason', 'archived'));
    end if;
  elsif not p_archived and classroom.archived_at is not null then
    update public.teacher_classrooms set archived_at = null where id = p_classroom_id;
  end if;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- 3. Join requests
-- ---------------------------------------------------------------------------------------------

create table if not exists public.teacher_classroom_join_requests (
  classroom_id uuid not null references public.teacher_classrooms (id) on delete cascade,
  student_id uuid not null references public.profiles (id) on delete cascade,
  requested_at timestamptz not null default now(),
  primary key (classroom_id, student_id)
);
comment on table public.teacher_classroom_join_requests is
  'Pending requests created by a valid join code. Only the owning teacher can approve or reject them.';
create index if not exists teacher_classroom_join_requests_student_idx
  on public.teacher_classroom_join_requests (student_id, requested_at desc);

alter table public.teacher_classroom_join_requests enable row level security;
alter table public.teacher_classroom_join_requests force row level security;
revoke all on public.teacher_classroom_join_requests from anon, authenticated;
grant select, delete on public.teacher_classroom_join_requests to authenticated;

create policy "students read own join requests"
  on public.teacher_classroom_join_requests for select to authenticated
  using (student_id = (select auth.uid()));
create policy "students cancel own join requests"
  on public.teacher_classroom_join_requests for delete to authenticated
  using (student_id = (select auth.uid()));
create policy "teachers read own classroom join requests"
  on public.teacher_classroom_join_requests for select to authenticated
  using ((select private.teacher_owns_classroom(classroom_id)));

-- Same signature as before; a valid code now records a pending request instead of a membership.
create or replace function public.join_teacher_classroom(p_join_code text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  target uuid;
begin
  perform private.assert_active_student();
  if p_join_code is null or p_join_code !~ '^[A-Fa-f0-9]{10}$' then
    raise exception 'invalid classroom code' using errcode = '22023';
  end if;

  select classroom.id into target
  from public.teacher_classrooms classroom
  join public.profiles teacher_profile on teacher_profile.id = classroom.teacher_id
  where classroom.join_code = upper(p_join_code)
    and classroom.archived_at is null
    and (classroom.join_code_expires_at is null or classroom.join_code_expires_at > now())
    and teacher_profile.role = 'teacher'::public.app_role
    and not teacher_profile.disabled;

  -- Unknown, expired and archived codes are indistinguishable to the caller.
  if target is null then
    raise exception 'classroom code not found or expired' using errcode = 'P0002';
  end if;

  if exists (
    select 1 from public.teacher_classroom_memberships m
    where m.classroom_id = target and m.student_id = (select auth.uid())
  ) then
    return target;
  end if;

  if (select count(*) from public.teacher_classroom_join_requests r where r.classroom_id = target) >= 200 then
    raise exception 'this classroom has too many pending requests' using errcode = '54000';
  end if;

  insert into public.teacher_classroom_join_requests (classroom_id, student_id)
  values (target, (select auth.uid()))
  on conflict (classroom_id, student_id) do nothing;
  return target;
end;
$$;
revoke all on function public.join_teacher_classroom(text) from public, anon;
grant execute on function public.join_teacher_classroom(text) to authenticated;

create or replace function public.teacher_pending_join_requests()
returns table (
  classroom_id uuid,
  student_id uuid,
  full_name text,
  university text,
  requested_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.assert_active_teacher();
  return query
    select r.classroom_id, p.id, p.full_name, p.university, r.requested_at
    from public.teacher_classroom_join_requests r
    join public.teacher_classrooms c on c.id = r.classroom_id
    join public.profiles p on p.id = r.student_id
    where c.teacher_id = (select auth.uid())
      and p.role = 'student'::public.app_role
      and not p.disabled
    order by r.requested_at;
end;
$$;

create or replace function public.decide_classroom_join_request(p_classroom_id uuid, p_student_id uuid, p_approve boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.owned_classroom(p_classroom_id, coalesce(p_approve, false));
  delete from public.teacher_classroom_join_requests
  where classroom_id = p_classroom_id and student_id = p_student_id;
  if not found then
    raise exception 'join request not found' using errcode = 'P0002';
  end if;
  if p_approve then
    if not exists (
      select 1 from public.profiles p
      where p.id = p_student_id and p.role = 'student'::public.app_role and not p.disabled
    ) then
      raise exception 'that student account is no longer active' using errcode = 'P0002';
    end if;
    insert into public.teacher_classroom_memberships (classroom_id, student_id)
    values (p_classroom_id, p_student_id)
    on conflict (classroom_id, student_id) do nothing;
  end if;
  perform private.write_audit(
    case when p_approve then 'classroom.join_approved' else 'classroom.join_rejected' end,
    'classroom', p_classroom_id, jsonb_build_object('student_id', p_student_id));
end;
$$;

-- Rosters of every classroom the teacher owns: names and universities only, never emails.
create or replace function public.teacher_classroom_rosters()
returns table (
  classroom_id uuid,
  student_id uuid,
  full_name text,
  university text,
  joined_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.assert_active_teacher();
  return query
    select m.classroom_id, p.id, p.full_name, p.university, m.joined_at
    from public.teacher_classroom_memberships m
    join public.teacher_classrooms c on c.id = m.classroom_id
    join public.profiles p on p.id = m.student_id
    where c.teacher_id = (select auth.uid())
    order by m.joined_at desc;
end;
$$;

-- The student view gains the archive flag. The return type changes, so recreate it.
drop function if exists public.student_teacher_classrooms();
create function public.student_teacher_classrooms()
returns table (
  classroom_id uuid,
  classroom_name text,
  teacher_id uuid,
  teacher_name text,
  teacher_university text,
  joined_at timestamptz,
  archived_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.assert_active_student();
  return query
    select classroom.id, classroom.name, teacher_profile.id,
      teacher_profile.full_name, teacher_profile.university, membership.joined_at, classroom.archived_at
    from public.teacher_classroom_memberships membership
    join public.teacher_classrooms classroom on classroom.id = membership.classroom_id
    join public.profiles teacher_profile on teacher_profile.id = classroom.teacher_id
    where membership.student_id = (select auth.uid())
      and teacher_profile.role = 'teacher'::public.app_role
      and not teacher_profile.disabled
    order by (classroom.archived_at is not null), membership.joined_at desc;
end;
$$;

create or replace function public.student_pending_join_requests()
returns table (
  classroom_id uuid,
  classroom_name text,
  teacher_name text,
  teacher_university text,
  requested_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.assert_active_student();
  return query
    select c.id, c.name, t.full_name, t.university, r.requested_at
    from public.teacher_classroom_join_requests r
    join public.teacher_classrooms c on c.id = r.classroom_id
    join public.profiles t on t.id = c.teacher_id
    where r.student_id = (select auth.uid())
    order by r.requested_at desc;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- 4. Per-classroom sharing
-- ---------------------------------------------------------------------------------------------

create table if not exists public.teacher_classroom_lesson_shares (
  classroom_id uuid not null references public.teacher_classrooms (id) on delete cascade,
  lesson_id uuid not null references public.teacher_lessons (id) on delete cascade,
  shared_at timestamptz not null default now(),
  primary key (classroom_id, lesson_id)
);
create index if not exists teacher_classroom_lesson_shares_lesson_idx
  on public.teacher_classroom_lesson_shares (lesson_id);

create table if not exists public.teacher_classroom_material_shares (
  classroom_id uuid not null references public.teacher_classrooms (id) on delete cascade,
  material_id uuid not null references public.teacher_materials (id) on delete cascade,
  shared_at timestamptz not null default now(),
  primary key (classroom_id, material_id)
);
create index if not exists teacher_classroom_material_shares_material_idx
  on public.teacher_classroom_material_shares (material_id);

alter table public.teacher_classroom_lesson_shares enable row level security;
alter table public.teacher_classroom_lesson_shares force row level security;
alter table public.teacher_classroom_material_shares enable row level security;
alter table public.teacher_classroom_material_shares force row level security;
revoke all on public.teacher_classroom_lesson_shares from anon, authenticated;
revoke all on public.teacher_classroom_material_shares from anon, authenticated;
grant select on public.teacher_classroom_lesson_shares to authenticated;
grant select on public.teacher_classroom_material_shares to authenticated;

create policy "teachers read own lesson shares"
  on public.teacher_classroom_lesson_shares for select to authenticated
  using ((select private.teacher_owns_classroom(classroom_id)));
create policy "enrolled students read their classroom lesson shares"
  on public.teacher_classroom_lesson_shares for select to authenticated
  using ((select private.student_in_classroom(classroom_id)));
create policy "teachers read own material shares"
  on public.teacher_classroom_material_shares for select to authenticated
  using ((select private.teacher_owns_classroom(classroom_id)));
create policy "enrolled students read their classroom material shares"
  on public.teacher_classroom_material_shares for select to authenticated
  using ((select private.student_in_classroom(classroom_id)));

-- Carry existing "shared with my classroom" state into the teacher's (single) existing classroom.
insert into public.teacher_classroom_lesson_shares (classroom_id, lesson_id, shared_at)
select c.id, l.id, l.shared_at
from public.teacher_lessons l
join public.teacher_classrooms c on c.teacher_id = l.teacher_id
where l.shared_at is not null
on conflict do nothing;
insert into public.teacher_classroom_material_shares (classroom_id, material_id, shared_at)
select c.id, m.id, m.shared_at
from public.teacher_materials m
join public.teacher_classrooms c on c.teacher_id = m.teacher_id
where m.shared_at is not null
on conflict do nothing;

-- shared_at becomes derived data. Clients change sharing only through the RPCs below.
revoke update (shared_at) on public.teacher_lessons from authenticated;
revoke update (shared_at) on public.teacher_materials from authenticated;
comment on column public.teacher_lessons.shared_at is
  'Earliest time the lesson is currently shared with any classroom; null when private. Maintained by triggers.';
comment on column public.teacher_materials.shared_at is
  'Earliest time the file is currently shared with any classroom; null when private. Maintained by triggers.';

create or replace function private.refresh_lesson_shared_at()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  target uuid := coalesce(new.lesson_id, old.lesson_id);
begin
  update public.teacher_lessons l
  set shared_at = (select min(s.shared_at) from public.teacher_classroom_lesson_shares s where s.lesson_id = target)
  where l.id = target
    and l.shared_at is distinct from (select min(s.shared_at) from public.teacher_classroom_lesson_shares s where s.lesson_id = target);
  return null;
end;
$$;
revoke all on function private.refresh_lesson_shared_at() from public, anon, authenticated;
create trigger teacher_classroom_lesson_shares_refresh
  after insert or delete on public.teacher_classroom_lesson_shares
  for each row execute function private.refresh_lesson_shared_at();

create or replace function private.refresh_material_shared_at()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  target uuid := coalesce(new.material_id, old.material_id);
begin
  update public.teacher_materials m
  set shared_at = (select min(s.shared_at) from public.teacher_classroom_material_shares s where s.material_id = target)
  where m.id = target
    and m.shared_at is distinct from (select min(s.shared_at) from public.teacher_classroom_material_shares s where s.material_id = target);
  return null;
end;
$$;
revoke all on function private.refresh_material_shared_at() from public, anon, authenticated;
create trigger teacher_classroom_material_shares_refresh
  after insert or delete on public.teacher_classroom_material_shares
  for each row execute function private.refresh_material_shared_at();

create or replace function public.set_classroom_lesson_share(p_lesson_id uuid, p_classroom_id uuid, p_shared boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.owned_classroom(p_classroom_id, true);
  if not exists (
    select 1 from public.teacher_lessons l where l.id = p_lesson_id and l.teacher_id = (select auth.uid())
  ) then
    raise exception 'lesson not found' using errcode = 'P0002';
  end if;
  if p_shared then
    insert into public.teacher_classroom_lesson_shares (classroom_id, lesson_id)
    values (p_classroom_id, p_lesson_id) on conflict do nothing;
  else
    delete from public.teacher_classroom_lesson_shares where classroom_id = p_classroom_id and lesson_id = p_lesson_id;
  end if;
end;
$$;

create or replace function public.set_classroom_material_share(p_material_id uuid, p_classroom_id uuid, p_shared boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.owned_classroom(p_classroom_id, true);
  if not exists (
    select 1 from public.teacher_materials m where m.id = p_material_id and m.teacher_id = (select auth.uid())
  ) then
    raise exception 'file not found' using errcode = 'P0002';
  end if;
  if p_shared then
    insert into public.teacher_classroom_material_shares (classroom_id, material_id)
    values (p_classroom_id, p_material_id) on conflict do nothing;
  else
    delete from public.teacher_classroom_material_shares where classroom_id = p_classroom_id and material_id = p_material_id;
  end if;
end;
$$;

-- Student read access now follows the classroom a lesson or file was shared with.
-- Archived classrooms keep granting read-only access to what was shared before archiving.
create or replace function private.student_can_read_lesson(p_lesson_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.teacher_classroom_lesson_shares share
    join public.teacher_classroom_memberships membership on membership.classroom_id = share.classroom_id
    join public.teacher_classrooms classroom on classroom.id = share.classroom_id
    join public.profiles student on student.id = membership.student_id
    join public.profiles teacher on teacher.id = classroom.teacher_id
    where share.lesson_id = p_lesson_id
      and membership.student_id = (select auth.uid())
      and student.role = 'student'::public.app_role and not student.disabled
      and teacher.role = 'teacher'::public.app_role and not teacher.disabled
  );
$$;
revoke all on function private.student_can_read_lesson(uuid) from public, anon;
grant execute on function private.student_can_read_lesson(uuid) to authenticated;

create or replace function private.student_can_read_material(p_material_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.teacher_classroom_material_shares share
    join public.teacher_classroom_memberships membership on membership.classroom_id = share.classroom_id
    join public.teacher_classrooms classroom on classroom.id = share.classroom_id
    join public.profiles student on student.id = membership.student_id
    join public.profiles teacher on teacher.id = classroom.teacher_id
    where share.material_id = p_material_id
      and membership.student_id = (select auth.uid())
      and student.role = 'student'::public.app_role and not student.disabled
      and teacher.role = 'teacher'::public.app_role and not teacher.disabled
  );
$$;
revoke all on function private.student_can_read_material(uuid) from public, anon;
grant execute on function private.student_can_read_material(uuid) to authenticated;

drop policy if exists "enrolled students read explicitly shared lessons" on public.teacher_lessons;
create policy "enrolled students read lessons shared with their classroom"
  on public.teacher_lessons for select to authenticated
  using (private.student_can_read_lesson(id));

drop policy if exists "enrolled students read shared teacher materials" on public.teacher_materials;
create policy "enrolled students read materials shared with their classroom"
  on public.teacher_materials for select to authenticated
  using (private.student_can_read_material(id));

drop policy if exists "students read shared classroom material objects" on storage.objects;
create policy "students read shared classroom material objects"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'teacher-materials'
    and exists (
      select 1 from public.teacher_materials m
      where m.storage_path = storage.objects.name
        and private.student_can_read_material(m.id)
    )
  );

-- ---------------------------------------------------------------------------------------------
-- 5. Audit log (admins only, kept for one year)
-- ---------------------------------------------------------------------------------------------

create table if not exists public.audit_log (
  id bigint generated always as identity primary key,
  occurred_at timestamptz not null default now(),
  actor_id uuid,
  actor_role text,
  action text not null check (action ~ '^[a-z_]+\.[a-z_]+$' and char_length(action) <= 64),
  target_type text not null check (target_type ~ '^[a-z_]+$' and char_length(target_type) <= 32),
  target_id uuid,
  details jsonb not null default '{}'::jsonb
    check (jsonb_typeof(details) = 'object' and pg_column_size(details) <= 4096)
);
comment on table public.audit_log is
  'Who did what to accounts and classrooms. Readable by admins only; entries older than one year are purged. actor_id has no foreign key so history survives account deletion.';
create index if not exists audit_log_occurred_idx on public.audit_log (occurred_at desc);

alter table public.audit_log enable row level security;
alter table public.audit_log force row level security;
revoke all on public.audit_log from anon, authenticated;
grant select on public.audit_log to authenticated;
grant select, insert on public.audit_log to service_role;
create policy "admins read audit log"
  on public.audit_log for select to authenticated
  using ((select private.is_admin()));

create or replace function private.write_audit(p_action text, p_target_type text, p_target_id uuid, p_details jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
begin
  insert into public.audit_log (actor_id, actor_role, action, target_type, target_id, details)
  values (
    actor,
    case when actor is null then 'system' else coalesce((select p.role::text from public.profiles p where p.id = actor), 'unknown') end,
    p_action, p_target_type, p_target_id, coalesce(p_details, '{}'::jsonb)
  );
  delete from public.audit_log where occurred_at < now() - interval '1 year';
end;
$$;
revoke all on function private.write_audit(text, text, uuid, jsonb) from public, anon, authenticated;

-- Edge Functions run as service_role (no auth.uid()); they pass the verified admin explicitly.
create or replace function public.service_write_audit(p_actor uuid, p_action text, p_target_type text, p_target_id uuid, p_details jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.audit_log (actor_id, actor_role, action, target_type, target_id, details)
  values (
    p_actor,
    coalesce((select p.role::text from public.profiles p where p.id = p_actor), case when p_actor is null then 'system' else 'unknown' end),
    p_action, p_target_type, p_target_id, coalesce(p_details, '{}'::jsonb)
  );
  delete from public.audit_log where occurred_at < now() - interval '1 year';
end;
$$;
revoke all on function public.service_write_audit(uuid, text, text, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.service_write_audit(uuid, text, text, uuid, jsonb) to service_role;

create or replace function private.audit_profiles()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    perform private.write_audit('account.deleted', 'account', old.id,
      jsonb_build_object('email', old.email, 'role', old.role::text));
    return old;
  end if;
  if old.disabled is distinct from new.disabled then
    perform private.write_audit(case when new.disabled then 'account.disabled' else 'account.enabled' end,
      'account', new.id, jsonb_build_object('email', new.email, 'role', new.role::text));
  end if;
  if old.role is distinct from new.role then
    perform private.write_audit('account.role_changed', 'account', new.id,
      jsonb_build_object('email', new.email, 'from', old.role::text, 'to', new.role::text));
  end if;
  return new;
end;
$$;
revoke all on function private.audit_profiles() from public, anon, authenticated;
drop trigger if exists profiles_audit on public.profiles;
create trigger profiles_audit
  after update of disabled, role or delete on public.profiles
  for each row execute function private.audit_profiles();

create or replace function private.audit_classrooms()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    perform private.write_audit('classroom.created', 'classroom', new.id, jsonb_build_object('name', new.name));
    return new;
  end if;
  if tg_op = 'DELETE' then
    perform private.write_audit('classroom.deleted', 'classroom', old.id, jsonb_build_object('name', old.name));
    return old;
  end if;
  if old.name is distinct from new.name then
    perform private.write_audit('classroom.renamed', 'classroom', new.id, jsonb_build_object('from', old.name, 'to', new.name));
  end if;
  if old.join_code is distinct from new.join_code then
    perform private.write_audit('classroom.code_rotated', 'classroom', new.id,
      jsonb_build_object('expires_at', new.join_code_expires_at));
  end if;
  if old.archived_at is null and new.archived_at is not null then
    perform private.write_audit('classroom.archived', 'classroom', new.id, jsonb_build_object('name', new.name));
  elsif old.archived_at is not null and new.archived_at is null then
    perform private.write_audit('classroom.restored', 'classroom', new.id, jsonb_build_object('name', new.name));
  end if;
  if old.teacher_id is distinct from new.teacher_id then
    perform private.write_audit('classroom.transferred', 'classroom', new.id,
      jsonb_build_object('from_teacher', old.teacher_id, 'to_teacher', new.teacher_id));
  end if;
  return new;
end;
$$;
revoke all on function private.audit_classrooms() from public, anon, authenticated;
drop trigger if exists teacher_classrooms_audit on public.teacher_classrooms;
create trigger teacher_classrooms_audit
  after insert or update or delete on public.teacher_classrooms
  for each row execute function private.audit_classrooms();

create or replace function private.audit_memberships()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    perform private.write_audit('classroom.member_added', 'classroom', new.classroom_id, jsonb_build_object('student_id', new.student_id));
    return new;
  end if;
  perform private.write_audit(
    case when (select auth.uid()) = old.student_id then 'classroom.member_left' else 'classroom.member_removed' end,
    'classroom', old.classroom_id, jsonb_build_object('student_id', old.student_id));
  return old;
end;
$$;
revoke all on function private.audit_memberships() from public, anon, authenticated;
drop trigger if exists teacher_classroom_memberships_audit on public.teacher_classroom_memberships;
create trigger teacher_classroom_memberships_audit
  after insert or delete on public.teacher_classroom_memberships
  for each row execute function private.audit_memberships();

create or replace function private.audit_join_requests()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    perform private.write_audit('classroom.join_requested', 'classroom', new.classroom_id, jsonb_build_object('student_id', new.student_id));
    return new;
  end if;
  -- Teacher decisions and archive clean-up are logged by their RPCs; log only a student's own cancellation here.
  if (select auth.uid()) = old.student_id then
    perform private.write_audit('classroom.join_cancelled', 'classroom', old.classroom_id, jsonb_build_object('student_id', old.student_id));
  end if;
  return old;
end;
$$;
revoke all on function private.audit_join_requests() from public, anon, authenticated;
create trigger teacher_classroom_join_requests_audit
  after insert or delete on public.teacher_classroom_join_requests
  for each row execute function private.audit_join_requests();

create or replace function private.audit_shares()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  item_type text := case when tg_table_name = 'teacher_classroom_lesson_shares' then 'lesson' else 'material' end;
  item uuid;
  classroom uuid;
begin
  if tg_op = 'INSERT' then
    item := case when item_type = 'lesson' then (to_jsonb(new) ->> 'lesson_id')::uuid else (to_jsonb(new) ->> 'material_id')::uuid end;
    classroom := new.classroom_id;
  else
    item := case when item_type = 'lesson' then (to_jsonb(old) ->> 'lesson_id')::uuid else (to_jsonb(old) ->> 'material_id')::uuid end;
    classroom := old.classroom_id;
  end if;
  perform private.write_audit(item_type || case when tg_op = 'INSERT' then '.shared' else '.unshared' end,
    item_type, item, jsonb_build_object('classroom_id', classroom));
  return null;
end;
$$;
revoke all on function private.audit_shares() from public, anon, authenticated;
create trigger teacher_classroom_lesson_shares_audit
  after insert or delete on public.teacher_classroom_lesson_shares
  for each row execute function private.audit_shares();
create trigger teacher_classroom_material_shares_audit
  after insert or delete on public.teacher_classroom_material_shares
  for each row execute function private.audit_shares();

create or replace function private.audit_teacher_content()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  item_type text := case when tg_table_name = 'teacher_lessons' then 'lesson' else 'material' end;
begin
  if tg_op = 'INSERT' then
    perform private.write_audit(item_type || case when item_type = 'lesson' then '.created' else '.uploaded' end,
      item_type, new.id, jsonb_build_object('title', new.title));
    return new;
  end if;
  perform private.write_audit(item_type || '.deleted', item_type, old.id, jsonb_build_object('title', old.title));
  return old;
end;
$$;
revoke all on function private.audit_teacher_content() from public, anon, authenticated;
create trigger teacher_lessons_audit
  after insert or delete on public.teacher_lessons
  for each row execute function private.audit_teacher_content();
create trigger teacher_materials_audit
  after insert or delete on public.teacher_materials
  for each row execute function private.audit_teacher_content();

create or replace function public.admin_audit_log(p_before timestamptz, p_limit integer)
returns table (
  id bigint,
  occurred_at timestamptz,
  actor_id uuid,
  actor_name text,
  actor_email text,
  actor_role text,
  action text,
  target_type text,
  target_id uuid,
  target_label text,
  details jsonb
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (select private.is_admin()) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  return query
    select a.id, a.occurred_at, a.actor_id, actor.full_name, actor.email, a.actor_role, a.action,
      a.target_type, a.target_id,
      coalesce(
        target_account.email,
        target_classroom.name,
        target_lesson.title,
        target_material.title,
        a.details ->> 'email',
        a.details ->> 'name',
        a.details ->> 'title'
      ),
      a.details
    from public.audit_log a
    left join public.profiles actor on actor.id = a.actor_id
    left join public.profiles target_account on a.target_type = 'account' and target_account.id = a.target_id
    left join public.teacher_classrooms target_classroom on a.target_type = 'classroom' and target_classroom.id = a.target_id
    left join public.teacher_lessons target_lesson on a.target_type = 'lesson' and target_lesson.id = a.target_id
    left join public.teacher_materials target_material on a.target_type = 'material' and target_material.id = a.target_id
    where p_before is null or a.occurred_at < p_before
    order by a.occurred_at desc, a.id desc
    limit least(greatest(coalesce(p_limit, 100), 1), 200);
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- 6. Transfer a departing teacher's content (service_role only, called by admin-delete-teacher)
-- ---------------------------------------------------------------------------------------------

create or replace function public.admin_transfer_teacher_records(p_source uuid, p_receiver uuid, p_actor uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  moved_classrooms integer;
  moved_lessons integer;
begin
  if p_source is null or p_receiver is null or p_source = p_receiver then
    raise exception 'choose a different receiving teacher' using errcode = '22023';
  end if;
  if not exists (select 1 from public.profiles p where p.id = p_source and p.role = 'teacher'::public.app_role) then
    raise exception 'source teacher not found' using errcode = 'P0002';
  end if;
  if not exists (
    select 1 from public.profiles p
    join public.teacher_workspaces w on w.teacher_id = p.id
    where p.id = p_receiver and p.role = 'teacher'::public.app_role and not p.disabled
  ) then
    raise exception 'receiving teacher must be an active teacher' using errcode = '22023';
  end if;

  update public.teacher_classrooms set teacher_id = p_receiver where teacher_id = p_source;
  get diagnostics moved_classrooms = row_count;
  update public.teacher_lessons set teacher_id = p_receiver where teacher_id = p_source;
  get diagnostics moved_lessons = row_count;

  perform public.service_write_audit(p_actor, 'teacher.content_transferred', 'account', p_source,
    jsonb_build_object('to_teacher', p_receiver, 'classrooms', moved_classrooms, 'lessons', moved_lessons));
  return jsonb_build_object('classrooms', moved_classrooms, 'lessons', moved_lessons);
end;
$$;
revoke all on function public.admin_transfer_teacher_records(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.admin_transfer_teacher_records(uuid, uuid, uuid) to service_role;

-- Called after the Storage object has been moved to <receiver>/<material>.<ext>.
create or replace function public.admin_reassign_teacher_material(p_material_id uuid, p_receiver uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.teacher_materials
  set teacher_id = p_receiver,
      storage_path = p_receiver::text || '/' || id::text || '.' || file_extension
  where id = p_material_id;
  if not found then
    raise exception 'file not found' using errcode = 'P0002';
  end if;
end;
$$;
revoke all on function public.admin_reassign_teacher_material(uuid, uuid) from public, anon, authenticated;
grant execute on function public.admin_reassign_teacher_material(uuid, uuid) to service_role;

-- ---------------------------------------------------------------------------------------------
-- Grants for the new public RPCs
-- ---------------------------------------------------------------------------------------------

revoke all on function public.teacher_classrooms_overview() from public, anon;
revoke all on function public.create_teacher_classroom(text, integer) from public, anon;
revoke all on function public.rename_teacher_classroom(uuid, text) from public, anon;
revoke all on function public.rotate_teacher_classroom_code(uuid, integer) from public, anon;
revoke all on function public.set_teacher_classroom_archived(uuid, boolean) from public, anon;
revoke all on function public.teacher_pending_join_requests() from public, anon;
revoke all on function public.decide_classroom_join_request(uuid, uuid, boolean) from public, anon;
revoke all on function public.teacher_classroom_rosters() from public, anon;
revoke all on function public.student_teacher_classrooms() from public, anon;
revoke all on function public.student_pending_join_requests() from public, anon;
revoke all on function public.set_classroom_lesson_share(uuid, uuid, boolean) from public, anon;
revoke all on function public.set_classroom_material_share(uuid, uuid, boolean) from public, anon;
revoke all on function public.admin_audit_log(timestamptz, integer) from public, anon;

grant execute on function public.teacher_classrooms_overview() to authenticated;
grant execute on function public.create_teacher_classroom(text, integer) to authenticated;
grant execute on function public.rename_teacher_classroom(uuid, text) to authenticated;
grant execute on function public.rotate_teacher_classroom_code(uuid, integer) to authenticated;
grant execute on function public.set_teacher_classroom_archived(uuid, boolean) to authenticated;
grant execute on function public.teacher_pending_join_requests() to authenticated;
grant execute on function public.decide_classroom_join_request(uuid, uuid, boolean) to authenticated;
grant execute on function public.teacher_classroom_rosters() to authenticated;
grant execute on function public.student_teacher_classrooms() to authenticated;
grant execute on function public.student_pending_join_requests() to authenticated;
grant execute on function public.set_classroom_lesson_share(uuid, uuid, boolean) to authenticated;
grant execute on function public.set_classroom_material_share(uuid, uuid, boolean) to authenticated;
grant execute on function public.admin_audit_log(timestamptz, integer) to authenticated;
