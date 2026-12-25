-- Module 11: classroom governance.
-- Staff aal2 sessions, up to five active classrooms, expiring codes, teacher-approved join
-- requests, archiving, per-classroom sharing, the admin audit log and teacher content transfer.
-- Runs after modules 3-10 against the same disposable database.

-- Two extra students for this module.
insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', '77777777-7777-4777-8777-777777777777', 'authenticated', 'authenticated', 'student-g@teacher-cms.local', '', now(), '{"provider":"email","providers":["email"]}', '{"full_name":"Student G","university":"Air University"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', '88888888-8888-4888-8888-888888888888', 'authenticated', 'authenticated', 'student-h@teacher-cms.local', '', now(), '{"provider":"email","providers":["email"]}', '{"full_name":"Student H","university":"Air University"}', now(), now())
on conflict (id) do nothing;

-- Helper: act as a user with a chosen assurance level for the rest of the transaction.
create or replace function pg_temp.act_as(p_user uuid, p_aal text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', p_user::text, true);
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', p_user, 'role', 'authenticated', 'aal', p_aal)::text, true);
end;
$$;
grant execute on function pg_temp.act_as(uuid, text) to authenticated;

-- ----- Privileges -----
do $$
begin
  if has_table_privilege('authenticated', 'public.teacher_classroom_join_requests', 'INSERT') then
    raise exception 'Join requests must be created only through the validated RPC';
  end if;
  if has_table_privilege('authenticated', 'public.teacher_classroom_lesson_shares', 'INSERT')
     or has_table_privilege('authenticated', 'public.teacher_classroom_material_shares', 'INSERT')
     or has_table_privilege('authenticated', 'public.teacher_classroom_lesson_shares', 'DELETE') then
    raise exception 'Shares must change only through the per-classroom RPCs';
  end if;
  if has_column_privilege('authenticated', 'public.teacher_lessons', 'shared_at', 'UPDATE') then
    raise exception 'Lesson shared_at must be derived data';
  end if;
  if has_table_privilege('authenticated', 'public.audit_log', 'INSERT')
     or has_table_privilege('authenticated', 'public.audit_log', 'DELETE')
     or has_table_privilege('anon', 'public.audit_log', 'SELECT') then
    raise exception 'The audit log must be append-only through server code and hidden from anonymous users';
  end if;
  if has_function_privilege('authenticated', 'public.admin_transfer_teacher_records(uuid, uuid, uuid)', 'EXECUTE')
     or has_function_privilege('authenticated', 'public.admin_reassign_teacher_material(uuid, uuid)', 'EXECUTE')
     or has_function_privilege('authenticated', 'public.service_write_audit(uuid, text, text, uuid, jsonb)', 'EXECUTE') then
    raise exception 'Transfer and service audit helpers must be service_role only';
  end if;
  if has_function_privilege('anon', 'public.create_teacher_classroom(text, integer)', 'EXECUTE')
     or has_function_privilege('anon', 'public.join_teacher_classroom(text)', 'EXECUTE') then
    raise exception 'Anonymous users must not call classroom RPCs';
  end if;
end;
$$;

-- ----- Staff 2FA: an aal1 teacher or admin session is locked out -----
begin;
set local role authenticated;
select pg_temp.act_as('a1111111-1111-4111-8111-111111111111', 'aal1');
do $$
declare n integer; rejected boolean := false;
begin
  if private.teacher_password_ready() then raise exception 'aal1 teacher must not be ready'; end if;
  select count(*) into n from public.teacher_lessons;
  if n <> 0 then raise exception 'aal1 teacher must not read own lessons'; end if;
  select count(*) into n from public.teacher_workspaces;
  if n <> 0 then raise exception 'aal1 teacher must not read own workspace'; end if;
  begin perform public.create_teacher_classroom('Blocked', null);
  exception when insufficient_privilege then rejected := true; end;
  if not rejected then raise exception 'aal1 teacher must not create classrooms'; end if;
end $$;
commit;

begin;
set local role authenticated;
select pg_temp.act_as('f6666666-6666-4666-8666-666666666666', 'aal1');
do $$
declare n integer; rejected boolean := false;
begin
  if private.is_admin() then raise exception 'aal1 admin must not count as admin'; end if;
  select count(*) into n from public.profiles;
  if n <> 1 then raise exception 'aal1 admin must see only their own profile'; end if;
  begin perform * from public.admin_audit_log(null, 10);
  exception when insufficient_privilege then rejected := true; end;
  if not rejected then raise exception 'aal1 admin must not read the audit log'; end if;
end $$;
commit;

-- ----- Several classrooms, the five-active limit and archive/restore -----
begin;
set local role authenticated;
select pg_temp.act_as('a1111111-1111-4111-8111-111111111111', 'aal2');
do $$
declare n integer; rejected boolean;
begin
  select count(*) into n from public.teacher_classrooms_overview() where archived_at is null;
  for i in (n + 1)..5 loop
    perform public.create_teacher_classroom('Section ' || i, 7);
  end loop;
  select count(*) into n from public.teacher_classrooms_overview() where archived_at is null;
  if n <> 5 then raise exception 'Teacher should reach exactly five active classrooms, got %', n; end if;
  rejected := false;
  begin perform public.create_teacher_classroom('Sixth section', null);
  exception when check_violation then rejected := true; end;
  if not rejected then raise exception 'A sixth active classroom must be refused'; end if;
  rejected := false;
  begin perform public.create_teacher_classroom('x', null);
  exception when invalid_parameter_value then rejected := true; end;
  if not rejected then raise exception 'One-character classroom names must be refused'; end if;
  rejected := false;
  begin perform public.rotate_teacher_classroom_code((select classroom_id from public.teacher_classrooms_overview() limit 1), 3);
  exception when invalid_parameter_value then rejected := true; end;
  if not rejected then raise exception 'Only 1, 7, 14 or 30 day expiry may be chosen'; end if;
end $$;
commit;

-- Name the two classrooms this module uses.
create temp table m11 (k text primary key, v text);
grant select, insert, update on m11 to authenticated;
begin;
set local role authenticated;
select pg_temp.act_as('a1111111-1111-4111-8111-111111111111', 'aal2');
insert into m11 select 'room1', classroom_id::text from public.teacher_classrooms_overview() where name = 'Section 4';
insert into m11 select 'room2', classroom_id::text from public.teacher_classrooms_overview() where name = 'Section 5';
select public.rename_teacher_classroom((select v::uuid from m11 where k = 'room1'), '  Data   Structures A ');
insert into m11 values ('code1', public.rotate_teacher_classroom_code((select v::uuid from m11 where k = 'room1'), 1));
insert into m11 values ('code2', public.rotate_teacher_classroom_code((select v::uuid from m11 where k = 'room2'), null));
do $$
begin
  if not exists (select 1 from public.teacher_classrooms_overview() where name = 'Data Structures A' and join_code_expires_at > now() + interval '23 hours') then
    raise exception 'Rename must tidy whitespace and rotation must set a one-day expiry';
  end if;
end $$;
commit;

-- Teacher B cannot see or change Teacher A's classrooms.
begin;
set local role authenticated;
select pg_temp.act_as('b2222222-2222-4222-8222-222222222222', 'aal2');
do $$
declare n integer; rejected boolean := false;
begin
  select count(*) into n from public.teacher_classrooms_overview() where classroom_id = (select v::uuid from m11 where k = 'room1');
  if n <> 0 then raise exception 'Teacher B must not see Teacher A classrooms'; end if;
  begin perform public.set_teacher_classroom_archived((select v::uuid from m11 where k = 'room1'), true);
  exception when no_data_found then rejected := true; end;
  if not rejected then raise exception 'Teacher B must not archive Teacher A classroom'; end if;
end $$;
commit;

-- ----- Join requests -----
begin;
set local role authenticated;
select pg_temp.act_as('77777777-7777-4777-8777-777777777777', 'aal1');
select public.join_teacher_classroom((select v from m11 where k = 'code1'));
select public.join_teacher_classroom((select v from m11 where k = 'code1'));
select public.join_teacher_classroom((select v from m11 where k = 'code2'));
do $$
declare n integer;
begin
  select count(*) into n from public.teacher_classroom_join_requests;
  if n <> 2 then raise exception 'Student G should have exactly two pending requests, got %', n; end if;
  select count(*) into n from public.teacher_classroom_memberships;
  if n <> 0 then raise exception 'A valid code alone must not enrol the student'; end if;
end $$;
commit;

begin;
set local role authenticated;
select pg_temp.act_as('88888888-8888-4888-8888-888888888888', 'aal1');
select public.join_teacher_classroom((select v from m11 where k = 'code1'));
commit;

-- Teacher B can neither list nor decide Teacher A's requests.
begin;
set local role authenticated;
select pg_temp.act_as('b2222222-2222-4222-8222-222222222222', 'aal2');
do $$
declare n integer; rejected boolean := false;
begin
  select count(*) into n from public.teacher_pending_join_requests();
  if n <> 0 then raise exception 'Teacher B must not see Teacher A join requests'; end if;
  select count(*) into n from public.teacher_classroom_join_requests;
  if n <> 0 then raise exception 'Teacher B must not read Teacher A join request rows'; end if;
  begin perform public.decide_classroom_join_request((select v::uuid from m11 where k = 'room1'), '77777777-7777-4777-8777-777777777777', true);
  exception when no_data_found then rejected := true; end;
  if not rejected then raise exception 'Teacher B must not approve Teacher A requests'; end if;
end $$;
commit;

-- Teacher A sees names and universities only, approves G into room 1 and rejects H.
begin;
set local role authenticated;
select pg_temp.act_as('a1111111-1111-4111-8111-111111111111', 'aal2');
do $$
declare n integer;
begin
  select count(*) into n from public.teacher_pending_join_requests()
  where classroom_id = (select v::uuid from m11 where k = 'room1') and full_name in ('Student G', 'Student H') and university = 'Air University';
  if n <> 2 then raise exception 'Teacher A should see both pending requests for room 1'; end if;
end $$;
select public.decide_classroom_join_request((select v::uuid from m11 where k = 'room1'), '77777777-7777-4777-8777-777777777777', true);
select public.decide_classroom_join_request((select v::uuid from m11 where k = 'room1'), '88888888-8888-4888-8888-888888888888', false);
commit;

begin;
set local role authenticated;
select pg_temp.act_as('88888888-8888-4888-8888-888888888888', 'aal1');
do $$
declare n integer;
begin
  select count(*) into n from public.teacher_classroom_memberships;
  if n <> 0 then raise exception 'A rejected student must not be enrolled'; end if;
  select count(*) into n from public.teacher_classroom_join_requests;
  if n <> 0 then raise exception 'A rejected request must be cleared'; end if;
end $$;
commit;

-- Student G cancels their own room 2 request.
begin;
set local role authenticated;
select pg_temp.act_as('77777777-7777-4777-8777-777777777777', 'aal1');
delete from public.teacher_classroom_join_requests where classroom_id = (select v::uuid from m11 where k = 'room2');
do $$
declare n integer;
begin
  select count(*) into n from public.student_pending_join_requests();
  if n <> 0 then raise exception 'A student must be able to cancel their own request'; end if;
  select count(*) into n from public.student_teacher_classrooms() where classroom_name = 'Data Structures A' and archived_at is null;
  if n <> 1 then raise exception 'Approved student should see room 1'; end if;
end $$;
commit;

-- An expired code is refused like an unknown code.
update public.teacher_classrooms set join_code_expires_at = now() - interval '1 minute'
where id = (select v::uuid from m11 where k = 'room2');
begin;
set local role authenticated;
select pg_temp.act_as('88888888-8888-4888-8888-888888888888', 'aal1');
do $$
declare rejected boolean := false;
begin
  begin perform public.join_teacher_classroom((select v from m11 where k = 'code2'));
  exception when no_data_found then rejected := true; end;
  if not rejected then raise exception 'An expired join code must be refused'; end if;
end $$;
commit;
update public.teacher_classrooms set join_code_expires_at = null
where id = (select v::uuid from m11 where k = 'room2');

-- ----- Per-classroom sharing -----
begin;
set local role authenticated;
select pg_temp.act_as('a1111111-1111-4111-8111-111111111111', 'aal2');
select public.set_classroom_lesson_share(l.id, (select v::uuid from m11 where k = 'room2'), true)
from public.teacher_lessons l where l.title = 'Teacher A private lesson';
do $$
declare rejected boolean := false;
begin
  begin
    perform public.set_classroom_lesson_share(
      (select id from public.teacher_lessons where title = 'Teacher A private lesson'),
      (select c.id from public.teacher_classrooms c where c.teacher_id = 'b2222222-2222-4222-8222-222222222222' limit 1),
      true);
  exception when no_data_found then rejected := true; end;
  if not rejected then raise exception 'A teacher must not share into another teacher classroom'; end if;
  if (select shared_at from public.teacher_lessons where title = 'Teacher A private lesson') is null then
    raise exception 'shared_at must be derived from classroom shares';
  end if;
end $$;
commit;

-- G is in room 1 only, so a lesson shared with room 2 stays invisible.
begin;
set local role authenticated;
select pg_temp.act_as('77777777-7777-4777-8777-777777777777', 'aal1');
do $$
declare n integer;
begin
  select count(*) into n from public.teacher_lessons where title = 'Teacher A private lesson';
  if n <> 0 then raise exception 'A lesson shared with another classroom must stay invisible'; end if;
end $$;
commit;

begin;
set local role authenticated;
select pg_temp.act_as('a1111111-1111-4111-8111-111111111111', 'aal2');
select public.set_classroom_lesson_share(l.id, (select v::uuid from m11 where k = 'room1'), true)
from public.teacher_lessons l where l.title = 'Teacher A private lesson';
commit;

begin;
set local role authenticated;
select pg_temp.act_as('77777777-7777-4777-8777-777777777777', 'aal1');
do $$
declare n integer;
begin
  select count(*) into n from public.teacher_lessons where title = 'Teacher A private lesson';
  if n <> 1 then raise exception 'A lesson shared with the student classroom must be visible'; end if;
  select count(*) into n from public.teacher_classroom_lesson_shares;
  if n <> 1 then raise exception 'The student should see only their own classroom share rows'; end if;
end $$;
commit;

-- ----- Archiving: pending requests dropped, no joins or sharing changes, read-only access kept -----
-- Student H was rejected from room1 above; skip the 10-hour wait (module 13 tests it).
update private.classroom_join_attempts set last_rejected_at = null where student_id = '88888888-8888-4888-8888-888888888888';
begin;
set local role authenticated;
select pg_temp.act_as('88888888-8888-4888-8888-888888888888', 'aal1');
select public.join_teacher_classroom((select v from m11 where k = 'code1'));
commit;

begin;
set local role authenticated;
select pg_temp.act_as('a1111111-1111-4111-8111-111111111111', 'aal2');
select public.set_teacher_classroom_archived((select v::uuid from m11 where k = 'room1'), true);
do $$
declare n integer; rejected boolean := false;
begin
  select count(*) into n from public.teacher_pending_join_requests() where classroom_id = (select v::uuid from m11 where k = 'room1');
  if n <> 0 then raise exception 'Archiving must drop pending requests'; end if;
  begin
    perform public.set_classroom_lesson_share((select id from public.teacher_lessons where title = 'Teacher A private lesson'),
      (select v::uuid from m11 where k = 'room1'), false);
  exception when object_not_in_prerequisite_state then rejected := true; end;
  if not rejected then raise exception 'Sharing must be frozen in an archived classroom'; end if;
  rejected := false;
  begin perform public.rotate_teacher_classroom_code((select v::uuid from m11 where k = 'room1'), 7);
  exception when object_not_in_prerequisite_state then rejected := true; end;
  if not rejected then raise exception 'Codes must not rotate in an archived classroom'; end if;
  -- Archived classrooms still count toward the five (20261225162230_classroom_rules.sql).
  rejected := false;
  begin perform public.create_teacher_classroom('Replacement section', 30);
  exception when check_violation then rejected := true; end;
  if not rejected then raise exception 'Archiving must not free a classroom place'; end if;
end $$;
commit;

begin;
set local role authenticated;
select pg_temp.act_as('88888888-8888-4888-8888-888888888888', 'aal1');
do $$
declare rejected boolean := false;
begin
  begin perform public.join_teacher_classroom((select v from m11 where k = 'code1'));
  exception when no_data_found then rejected := true; end;
  if not rejected then raise exception 'An archived classroom must not accept join requests'; end if;
end $$;
commit;

begin;
set local role authenticated;
select pg_temp.act_as('77777777-7777-4777-8777-777777777777', 'aal1');
do $$
declare n integer;
begin
  select count(*) into n from public.teacher_lessons where title = 'Teacher A private lesson';
  if n <> 1 then raise exception 'Students keep read-only access to lessons shared with an archived classroom'; end if;
  select count(*) into n from public.student_teacher_classrooms() where archived_at is not null;
  if n <> 1 then raise exception 'Students should see that the classroom is archived'; end if;
end $$;
commit;

-- ----- Audit log -----
begin;
set local role authenticated;
select pg_temp.act_as('a1111111-1111-4111-8111-111111111111', 'aal2');
do $$
declare n integer;
begin
  select count(*) into n from public.audit_log;
  if n <> 0 then raise exception 'Teachers must not read the audit log'; end if;
end $$;
commit;

insert into public.audit_log (occurred_at, action, target_type, details)
values (now() - interval '400 days', 'test.stale', 'test', '{}');

begin;
set local role authenticated;
select pg_temp.act_as('f6666666-6666-4666-8666-666666666666', 'aal2');
do $$
declare n integer;
begin
  select count(*) into n from public.admin_audit_log(null, 200) where action in (
    'classroom.created', 'classroom.renamed', 'classroom.code_rotated', 'classroom.join_requested',
    'classroom.join_approved', 'classroom.join_rejected', 'classroom.join_cancelled', 'classroom.member_added',
    'lesson.shared', 'classroom.archived', 'classroom.requests_dropped');
  if n < 11 then raise exception 'Expected classroom actions in the audit log, found %', n; end if;
  select count(*) into n from public.admin_audit_log(null, 200)
  where action = 'classroom.join_approved' and actor_name = 'Teacher A' and actor_role = 'teacher'
    and details ->> 'student_id' = '77777777-7777-4777-8777-777777777777';
  if n <> 1 then raise exception 'Audit entries must name the acting teacher'; end if;
end $$;
commit;

-- Disabling an account is recorded with the acting admin.
begin;
set local role authenticated;
select pg_temp.act_as('f6666666-6666-4666-8666-666666666666', 'aal2');
select public.admin_set_disabled('88888888-8888-4888-8888-888888888888', true);
do $$
begin
  if not exists (select 1 from public.admin_audit_log(null, 20) where action = 'account.disabled' and actor_role = 'admin'
                 and target_label = 'student-h@teacher-cms.local') then
    raise exception 'Disabling an account must be audited with the acting admin';
  end if;
  if exists (select 1 from public.audit_log where action = 'test.stale') then
    raise exception 'Entries older than one year must be purged when new entries are written';
  end if;
end $$;
commit;

-- ----- Transfer a departing teacher's content -----
insert into public.teacher_materials (id, teacher_id, title, file_name, file_extension, mime_type, storage_path, size_bytes)
values ('33333333-3333-4333-8333-333333333333', 'a1111111-1111-4111-8111-111111111111', 'Transfer handout', 'notes.cpp', 'cpp', 'text/plain',
  'a1111111-1111-4111-8111-111111111111/33333333-3333-4333-8333-333333333333.cpp', 10);

begin;
set local role service_role;
do $$
declare rejected boolean := false; moved jsonb;
begin
  begin perform public.admin_transfer_teacher_records('a1111111-1111-4111-8111-111111111111', 'd4444444-4444-4444-8444-444444444444', null);
  exception when invalid_parameter_value then rejected := true; end;
  if not rejected then raise exception 'Content must not move to a disabled teacher'; end if;
  moved := public.admin_transfer_teacher_records('a1111111-1111-4111-8111-111111111111', 'b2222222-2222-4222-8222-222222222222',
    'f6666666-6666-4666-8666-666666666666');
  if (moved ->> 'classrooms')::int < 5 or (moved ->> 'lessons')::int < 1 then
    raise exception 'All classrooms and lessons must move, got %', moved;
  end if;
  perform public.admin_reassign_teacher_material('33333333-3333-4333-8333-333333333333', 'b2222222-2222-4222-8222-222222222222');
end $$;
commit;

do $$
begin
  if exists (select 1 from public.teacher_classrooms where teacher_id = 'a1111111-1111-4111-8111-111111111111')
     or exists (select 1 from public.teacher_lessons where teacher_id = 'a1111111-1111-4111-8111-111111111111') then
    raise exception 'Nothing may remain with the departing teacher';
  end if;
  if not exists (select 1 from public.teacher_materials where id = '33333333-3333-4333-8333-333333333333'
                 and teacher_id = 'b2222222-2222-4222-8222-222222222222'
                 and storage_path = 'b2222222-2222-4222-8222-222222222222/33333333-3333-4333-8333-333333333333.cpp') then
    raise exception 'A reassigned file must point at the receiving teacher folder';
  end if;
  if not exists (select 1 from public.audit_log where action = 'teacher.content_transferred'
                 and actor_id = 'f6666666-6666-4666-8666-666666666666') then
    raise exception 'The transfer must be audited with the acting admin';
  end if;
end $$;

-- Enrolled students follow their classroom to the receiving teacher.
begin;
set local role authenticated;
select pg_temp.act_as('77777777-7777-4777-8777-777777777777', 'aal1');
do $$
declare n integer;
begin
  select count(*) into n from public.student_teacher_classrooms() where teacher_name = 'Teacher B';
  if n <> 1 then raise exception 'The student must now be in Teacher B classroom'; end if;
  select count(*) into n from public.teacher_lessons where title = 'Teacher A private lesson';
  if n <> 1 then raise exception 'Shared lessons must stay readable after transfer'; end if;
end $$;
commit;

select 'Module 11 classroom governance assertions passed' as test_result;
