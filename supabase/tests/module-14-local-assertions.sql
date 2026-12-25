-- Module 14: students leave classrooms and see rejected requests
-- (20261225162236_student_leave_and_rejections.sql). Runs after module 13, whose students it uses.

create or replace function pg_temp.act_as(p_user uuid, p_aal text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', p_user::text, true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', p_user, 'role', 'authenticated', 'aal', p_aal)::text, true);
end;
$$;
grant execute on function pg_temp.act_as(uuid, text) to authenticated;

-- A classroom of teacher A's with two students of its own.
insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
select '00000000-0000-0000-0000-000000000000', ('14000000-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid, 'authenticated', 'authenticated',
  'm14-student-' || i || '@teacher-cms.local', '', now(), '{"provider":"email","providers":["email"]}',
  jsonb_build_object('full_name', 'Leaving Student ' || i, 'university', 'Air University'), now(), now()
from generate_series(1, 2) as i
on conflict (id) do nothing;
delete from public.teacher_classrooms where teacher_id = 'a1111111-1111-4111-8111-111111111111';

create temporary table m14 (k text primary key, v text);
grant select, insert on m14 to authenticated;

begin;
set local role authenticated;
select pg_temp.act_as('a1111111-1111-4111-8111-111111111111', 'aal2');
insert into m14 values ('room', public.create_teacher_classroom('M14 room', null)::text);
insert into m14 select 'code', join_code from public.teacher_classrooms_overview() where name = 'M14 room';
commit;

-- ----- A rejection is shown to that student only, with the wait -----
begin;
set local role authenticated;
select pg_temp.act_as('14000000-0000-4000-8000-000000000001', 'aal1');
select public.join_teacher_classroom((select v from m14 where k = 'code'));
do $$ begin
  if exists (select 1 from public.student_rejected_join_requests()) then raise exception 'A pending request is not a rejection'; end if;
end $$;
select pg_temp.act_as('14000000-0000-4000-8000-000000000002', 'aal1');
select public.join_teacher_classroom((select v from m14 where k = 'code'));
select pg_temp.act_as('a1111111-1111-4111-8111-111111111111', 'aal2');
select public.decide_classroom_join_request((select v::uuid from m14 where k = 'room'), '14000000-0000-4000-8000-000000000001', false);
select public.decide_classroom_join_request((select v::uuid from m14 where k = 'room'), '14000000-0000-4000-8000-000000000002', true);
select pg_temp.act_as('14000000-0000-4000-8000-000000000001', 'aal1');
do $$ begin
  if (select count(*) from public.student_rejected_join_requests()
      where classroom_name = 'M14 room' and teacher_name is not null and requests_left = 9 and retry_after = rejected_at + interval '10 hours') <> 1 then
    raise exception 'The student must see the rejection and when they can ask again';
  end if;
end $$;
select pg_temp.act_as('14000000-0000-4000-8000-000000000002', 'aal1');
do $$ begin
  if exists (select 1 from public.student_rejected_join_requests()) then raise exception 'Another student must not see the rejection'; end if;
end $$;
select pg_temp.act_as('a1111111-1111-4111-8111-111111111111', 'aal2');
do $$
declare rejected boolean := false;
begin
  begin perform public.student_rejected_join_requests();
  exception when insufficient_privilege then rejected := true; end;
  if not rejected then raise exception 'Only students may list rejected requests'; end if;
end $$;
commit;

-- ----- After the wait the notice stays without one; it goes after 14 days -----
update private.classroom_join_attempts set last_rejected_at = now() - interval '11 hours' where student_id = '14000000-0000-4000-8000-000000000001';
begin;
set local role authenticated;
select pg_temp.act_as('14000000-0000-4000-8000-000000000001', 'aal1');
do $$ begin
  if (select count(*) from public.student_rejected_join_requests() where retry_after is null) <> 1 then
    raise exception 'A rejection must stay visible once the wait is over';
  end if;
end $$;
commit;
update private.classroom_join_attempts set last_rejected_at = now() - interval '15 days' where student_id = '14000000-0000-4000-8000-000000000001';
begin;
set local role authenticated;
select pg_temp.act_as('14000000-0000-4000-8000-000000000001', 'aal1');
do $$ begin
  if exists (select 1 from public.student_rejected_join_requests()) then raise exception 'An old rejection must no longer be shown'; end if;
end $$;
commit;
update private.classroom_join_attempts set last_rejected_at = now() - interval '11 hours' where student_id = '14000000-0000-4000-8000-000000000001';

-- ----- Asking again and being approved ends the rejection -----
begin;
set local role authenticated;
select pg_temp.act_as('14000000-0000-4000-8000-000000000001', 'aal1');
select public.join_teacher_classroom((select v from m14 where k = 'code'));
do $$ begin
  if exists (select 1 from public.student_rejected_join_requests()) then raise exception 'A new request must replace the rejection'; end if;
end $$;
select pg_temp.act_as('a1111111-1111-4111-8111-111111111111', 'aal2');
select public.decide_classroom_join_request((select v::uuid from m14 where k = 'room'), '14000000-0000-4000-8000-000000000001', true);

-- ----- A student leaves only their own classroom place -----
select pg_temp.act_as('14000000-0000-4000-8000-000000000001', 'aal1');
delete from public.teacher_classroom_memberships
where classroom_id = (select v::uuid from m14 where k = 'room') and student_id = '14000000-0000-4000-8000-000000000002';
delete from public.teacher_classroom_memberships
where classroom_id = (select v::uuid from m14 where k = 'room') and student_id = '14000000-0000-4000-8000-000000000001';
do $$ begin
  if exists (select 1 from public.student_teacher_classrooms()) then raise exception 'The student must have left'; end if;
  if exists (select 1 from public.student_rejected_join_requests()) then raise exception 'Leaving must not bring back an earlier rejection'; end if;
end $$;
commit;

do $$
declare room uuid := (select v::uuid from m14 where k = 'room');
begin
  if (select array_agg(student_id::text) from public.teacher_classroom_memberships where classroom_id = room) <> array['14000000-0000-4000-8000-000000000002'] then
    raise exception 'A student must not remove another student';
  end if;
  if (select count(*) from public.audit_log where action = 'classroom.member_left' and target_id = room) <> 1 then
    raise exception 'Leaving must be audited as leaving';
  end if;
end $$;

-- ----- A disabled student can't -----
update public.profiles set disabled = true where id = '14000000-0000-4000-8000-000000000002';
begin;
set local role authenticated;
select pg_temp.act_as('14000000-0000-4000-8000-000000000002', 'aal1');
delete from public.teacher_classroom_memberships where student_id = '14000000-0000-4000-8000-000000000002';
commit;
do $$ begin
  if not exists (select 1 from public.teacher_classroom_memberships where student_id = '14000000-0000-4000-8000-000000000002') then
    raise exception 'A disabled account must not change memberships';
  end if;
end $$;
update public.profiles set disabled = false where id = '14000000-0000-4000-8000-000000000002';

select 'Module 14 leaving and rejection assertions passed' as test_result;
