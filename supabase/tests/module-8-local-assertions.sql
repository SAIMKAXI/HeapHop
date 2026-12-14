-- Module 8 classroom enrollment, roster identity, inactive-teacher revocation,
-- and explicit lesson-sharing RLS checks.

do $$
begin
  if to_regclass('public.teacher_classrooms') is null or to_regclass('public.teacher_classroom_memberships') is null then
    raise exception 'Classroom tables are missing';
  end if;
  if has_column_privilege('authenticated', 'public.teacher_classrooms', 'join_code', 'SELECT') then
    raise exception 'Invite codes must not be directly selectable';
  end if;
  if has_table_privilege('authenticated', 'public.teacher_classroom_memberships', 'INSERT') then
    raise exception 'Students must join only through the validated RPC';
  end if;
  if has_table_privilege('anon', 'public.teacher_classroom_memberships', 'SELECT')
     or has_table_privilege('anon', 'public.teacher_classrooms', 'SELECT') then
    raise exception 'Anonymous users must not read classroom data';
  end if;
  if not has_function_privilege('authenticated', 'public.teacher_classroom_rosters()', 'EXECUTE')
     or not has_function_privilege('authenticated', 'public.student_teacher_classrooms()', 'EXECUTE') then
    raise exception 'Safe classroom identity functions must be available to signed-in users';
  end if;
  if has_function_privilege('anon', 'public.teacher_classroom_rosters()', 'EXECUTE')
     or has_function_privilege('anon', 'public.student_teacher_classrooms()', 'EXECUTE') then
    raise exception 'Anonymous users must not call classroom identity functions';
  end if;
end;
$$;

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'a1111111-1111-4111-8111-111111111111', true);
select set_config('request.jwt.claims', '{"sub":"a1111111-1111-4111-8111-111111111111","role":"authenticated","aal":"aal2"}', true);
select join_code as invite_code from public.teacher_classrooms_overview() limit 1 \gset
commit;

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'c3333333-3333-4333-8333-333333333333', true);
select set_config('request.jwt.claims', '{"sub":"c3333333-3333-4333-8333-333333333333","role":"authenticated","aal":"aal2"}', true);
select public.join_teacher_classroom(:'invite_code');
do $$
declare n integer;
begin
  select count(*) into n from public.teacher_classroom_memberships;
  if n <> 0 then raise exception 'A join code must create a pending request, not a membership'; end if;
  select count(*) into n from public.student_pending_join_requests() where teacher_name = 'Teacher A';
  if n <> 1 then raise exception 'Student should see their pending join request'; end if;
end
$$;
commit;

-- The owning teacher approves the request; only then does the student become a member.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'a1111111-1111-4111-8111-111111111111', true);
select set_config('request.jwt.claims', '{"sub":"a1111111-1111-4111-8111-111111111111","role":"authenticated","aal":"aal2"}', true);
select public.decide_classroom_join_request(c.id, 'c3333333-3333-4333-8333-333333333333', true)
from public.teacher_classrooms c limit 1;
commit;

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'c3333333-3333-4333-8333-333333333333', true);
select set_config('request.jwt.claims', '{"sub":"c3333333-3333-4333-8333-333333333333","role":"authenticated","aal":"aal2"}', true);
do $$
declare n integer;
begin
  select count(*) into n from public.teacher_classroom_join_requests;
  if n <> 0 then raise exception 'Approval must clear the pending request'; end if;
  select count(*) into n from public.teacher_classroom_memberships;
  if n <> 1 then raise exception 'Student should see their own membership after approval'; end if;
  select count(*) into n from public.student_teacher_classrooms()
    where teacher_name = 'Teacher A' and teacher_university = 'Air University';
  if n <> 1 then raise exception 'Student should see the enrolled teacher name and university'; end if;
end
$$;
commit;

-- The owning teacher receives a safe roster (name and university only), not profile emails.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'a1111111-1111-4111-8111-111111111111', true);
select set_config('request.jwt.claims', '{"sub":"a1111111-1111-4111-8111-111111111111","role":"authenticated","aal":"aal2"}', true);
do $$
declare n integer;
begin
  select count(*) into n from public.teacher_classroom_rosters()
    where full_name = 'Student' and university = 'Air University';
  if n <> 1 then raise exception 'Teacher A should see the enrolled student name and university'; end if;
end
$$;
commit;

-- A different teacher must not receive Teacher A's roster.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'b2222222-2222-4222-8222-222222222222', true);
select set_config('request.jwt.claims', '{"sub":"b2222222-2222-4222-8222-222222222222","role":"authenticated","aal":"aal2"}', true);
do $$
declare n integer;
begin
  select count(*) into n from public.teacher_classroom_rosters();
  if n <> 0 then raise exception 'Teacher B must not see Teacher A roster members'; end if;
end
$$;
commit;

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'a1111111-1111-4111-8111-111111111111', true);
select set_config('request.jwt.claims', '{"sub":"a1111111-1111-4111-8111-111111111111","role":"authenticated","aal":"aal2"}', true);
select public.set_classroom_lesson_share(l.id, c.id, true)
from public.teacher_lessons l cross join public.teacher_classrooms c
where l.title = 'Teacher A private lesson';
commit;

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'c3333333-3333-4333-8333-333333333333', true);
select set_config('request.jwt.claims', '{"sub":"c3333333-3333-4333-8333-333333333333","role":"authenticated","aal":"aal2"}', true);
do $$
declare n integer;
begin
  select count(*) into n from public.teacher_lessons where title = 'Teacher A private lesson';
  if n <> 1 then raise exception 'Enrolled student should see explicitly shared lesson'; end if;
  select count(*) into n from public.teacher_lessons where title = 'Teacher B private lesson';
  if n <> 0 then raise exception 'Student must not see another teacher private lesson'; end if;
end
$$;
commit;

-- Disabling the owning teacher immediately hides the classroom and shared lesson,
-- and the old invite code cannot accept new students.
update public.profiles set disabled = true
where id = 'a1111111-1111-4111-8111-111111111111';
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'c3333333-3333-4333-8333-333333333333', true);
select set_config('request.jwt.claims', '{"sub":"c3333333-3333-4333-8333-333333333333","role":"authenticated","aal":"aal2"}', true);
select set_config('app.teacher_cms_test_invite_code', :'invite_code', true);
do $$
declare n integer; rejected boolean := false;
begin
  select count(*) into n from public.teacher_classrooms;
  if n <> 0 then raise exception 'Disabled teacher classroom must be hidden'; end if;
  select count(*) into n from public.student_teacher_classrooms();
  if n <> 0 then raise exception 'Disabled teacher must disappear from student classroom list'; end if;
  select count(*) into n from public.teacher_lessons where title = 'Teacher A private lesson';
  if n <> 0 then raise exception 'Disabled teacher shared lesson access must be revoked'; end if;
  begin
    perform public.join_teacher_classroom(current_setting('app.teacher_cms_test_invite_code'));
  exception when no_data_found then
    rejected := true;
  end;
  if not rejected then raise exception 'A disabled teacher invite code must not accept new students'; end if;
end
$$;
commit;
update public.profiles set disabled = false
where id = 'a1111111-1111-4111-8111-111111111111';

-- Demoting the owning teacher has the same access-revocation and invite-code behavior.
update public.profiles set role = 'student'::public.app_role
where id = 'a1111111-1111-4111-8111-111111111111';
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'c3333333-3333-4333-8333-333333333333', true);
select set_config('request.jwt.claims', '{"sub":"c3333333-3333-4333-8333-333333333333","role":"authenticated","aal":"aal2"}', true);
select set_config('app.teacher_cms_test_invite_code', :'invite_code', true);
do $$
declare n integer; rejected boolean := false;
begin
  select count(*) into n from public.teacher_classrooms;
  if n <> 0 then raise exception 'Demoted teacher classroom must be hidden'; end if;
  select count(*) into n from public.teacher_lessons where title = 'Teacher A private lesson';
  if n <> 0 then raise exception 'Demoted teacher shared lesson access must be revoked'; end if;
  begin
    perform public.join_teacher_classroom(current_setting('app.teacher_cms_test_invite_code'));
  exception when no_data_found then
    rejected := true;
  end;
  if not rejected then raise exception 'A demoted teacher invite code must not accept new students'; end if;
end
$$;
commit;
update public.profiles set role = 'teacher'::public.app_role
where id = 'a1111111-1111-4111-8111-111111111111';

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'a1111111-1111-4111-8111-111111111111', true);
select set_config('request.jwt.claims', '{"sub":"a1111111-1111-4111-8111-111111111111","role":"authenticated","aal":"aal2"}', true);
select public.set_classroom_lesson_share(l.id, c.id, false)
from public.teacher_lessons l cross join public.teacher_classrooms c
where l.title = 'Teacher A private lesson';
commit;
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'c3333333-3333-4333-8333-333333333333', true);
select set_config('request.jwt.claims', '{"sub":"c3333333-3333-4333-8333-333333333333","role":"authenticated","aal":"aal2"}', true);
do $$
declare n integer;
begin
  select count(*) into n from public.teacher_lessons where title = 'Teacher A private lesson';
  if n <> 0 then raise exception 'Unsharing must revoke student access'; end if;
end
$$;
commit;

-- The teacher can remove a member from their own roster; this immediately removes classroom
-- visibility and access to every lesson shared by that teacher.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'a1111111-1111-4111-8111-111111111111', true);
select set_config('request.jwt.claims', '{"sub":"a1111111-1111-4111-8111-111111111111","role":"authenticated","aal":"aal2"}', true);
delete from public.teacher_classroom_memberships
where student_id = 'c3333333-3333-4333-8333-333333333333';
commit;
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'c3333333-3333-4333-8333-333333333333', true);
select set_config('request.jwt.claims', '{"sub":"c3333333-3333-4333-8333-333333333333","role":"authenticated","aal":"aal2"}', true);
do $$
declare n integer;
begin
  select count(*) into n from public.student_teacher_classrooms();
  if n <> 0 then raise exception 'Removed student must no longer see the classroom'; end if;
end
$$;
commit;

select 'Module 8 classroom security and user-flow assertions passed' as test_result;
