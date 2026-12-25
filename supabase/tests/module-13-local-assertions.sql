-- Module 13: classroom and file rules (20261225162230_classroom_rules.sql).
-- Five classrooms per teacher (archived included, deleting frees a place), 70 students per
-- classroom, 3 active classrooms per student, 10 join requests per classroom with a 10-hour wait
-- after a rejection, and 10 MiB / 200 MiB file limits. Runs after modules 3-12.
-- Teacher A (a1111111-...) has no classrooms left after module 11.

create or replace function pg_temp.act_as(p_user uuid, p_aal text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', p_user::text, true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', p_user, 'role', 'authenticated', 'aal', p_aal)::text, true);
end;
$$;
grant execute on function pg_temp.act_as(uuid, text) to authenticated;

-- Three named students and 70 more to fill a classroom.
insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
select '00000000-0000-0000-0000-000000000000', ('13000000-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid, 'authenticated', 'authenticated',
  'm13-student-' || i || '@teacher-cms.local', '', now(), '{"provider":"email","providers":["email"]}',
  jsonb_build_object('full_name', 'Module Student ' || i, 'university', 'Air University'), now(), now()
from generate_series(1, 73) as i
on conflict (id) do nothing;

create temporary table m13 (k text primary key, v text);
grant select, insert on m13 to authenticated;

-- ----- Five classrooms in total; archiving does not free a place; deleting does -----
begin;
set local role authenticated;
select pg_temp.act_as('a1111111-1111-4111-8111-111111111111', 'aal2');
do $$
declare rejected boolean := false;
begin
  for i in 1..5 loop
    insert into m13 values ('room' || i, public.create_teacher_classroom('M13 room ' || i, null)::text);
    insert into m13 select 'code' || i, join_code from public.teacher_classrooms_overview() where name = 'M13 room ' || i;
  end loop;
  begin perform public.create_teacher_classroom('M13 room 6', null);
  exception when check_violation then rejected := true; end;
  if not rejected then raise exception 'A sixth classroom must be refused'; end if;

  perform public.set_teacher_classroom_archived((select v::uuid from m13 where k = 'room5'), true);
  rejected := false;
  begin perform public.create_teacher_classroom('M13 room 6', null);
  exception when check_violation then rejected := true; end;
  if not rejected then raise exception 'An archived classroom must still count toward the five'; end if;

  rejected := false;
  begin perform public.delete_teacher_classroom((select v::uuid from m13 where k = 'room5'), 'Wrong name');
  exception when invalid_parameter_value then rejected := true; end;
  if not rejected then raise exception 'Deleting must require the exact classroom name'; end if;
  perform public.delete_teacher_classroom((select v::uuid from m13 where k = 'room5'), 'M13 room 5');
  if exists (select 1 from public.teacher_classrooms where id = (select v::uuid from m13 where k = 'room5')) then
    raise exception 'The classroom must be deleted';
  end if;
  perform public.create_teacher_classroom('M13 room 6', null);
end $$;
commit;

do $$
begin
  if not exists (select 1 from public.audit_log where action = 'classroom.deleted') then
    raise exception 'Deleting a classroom must be audited';
  end if;
end $$;

-- Another teacher cannot delete it.
begin;
set local role authenticated;
select pg_temp.act_as('b2222222-2222-4222-8222-222222222222', 'aal2');
do $$
declare rejected boolean := false;
begin
  begin perform public.delete_teacher_classroom((select v::uuid from m13 where k = 'room1'), 'M13 room 1');
  exception when no_data_found then rejected := true; end;
  if not rejected then raise exception 'Only the owner may delete a classroom'; end if;
end $$;
commit;

-- ----- A student is in at most three active classrooms -----
-- Student 1 asks rooms 1-3 and is approved in each.
begin;
set local role authenticated;
select pg_temp.act_as('13000000-0000-4000-8000-000000000001', 'aal1');
select public.join_teacher_classroom((select v from m13 where k = 'code' || i)) from generate_series(1, 3) as i;
commit;
begin;
set local role authenticated;
select pg_temp.act_as('a1111111-1111-4111-8111-111111111111', 'aal2');
select public.decide_classroom_join_request((select v::uuid from m13 where k = 'room' || i), '13000000-0000-4000-8000-000000000001', true)
from generate_series(1, 3) as i;
commit;

begin;
set local role authenticated;
select pg_temp.act_as('13000000-0000-4000-8000-000000000001', 'aal1');
do $$
declare rejected boolean := false;
begin
  begin perform public.join_teacher_classroom((select v from m13 where k = 'code4'));
  exception when sqlstate 'HH011' then rejected := true; end;
  if not rejected then raise exception 'A fourth classroom request must be refused'; end if;
end $$;
commit;

-- Archiving room 1 frees one of the student's places; they ask room 4. Restoring room 1 makes
-- three again, so the teacher can't approve room 4.
begin;
set local role authenticated;
select pg_temp.act_as('a1111111-1111-4111-8111-111111111111', 'aal2');
select public.set_teacher_classroom_archived((select v::uuid from m13 where k = 'room1'), true);
commit;
begin;
set local role authenticated;
select pg_temp.act_as('13000000-0000-4000-8000-000000000001', 'aal1');
select public.join_teacher_classroom((select v from m13 where k = 'code4'));
commit;
begin;
set local role authenticated;
select pg_temp.act_as('a1111111-1111-4111-8111-111111111111', 'aal2');
select public.set_teacher_classroom_archived((select v::uuid from m13 where k = 'room1'), false);
do $$
declare rejected boolean := false;
begin
  begin perform public.decide_classroom_join_request((select v::uuid from m13 where k = 'room4'), '13000000-0000-4000-8000-000000000001', true);
  exception when sqlstate 'HH011' then rejected := true; end;
  if not rejected then raise exception 'Approval must refuse a student already in three classrooms'; end if;
  if not exists (select 1 from public.teacher_pending_join_requests() where student_id = '13000000-0000-4000-8000-000000000001') then
    raise exception 'A refused approval must keep the request pending';
  end if;
end $$;
commit;

-- ----- Ten requests per classroom, and a 10-hour wait after a rejection -----
begin;
set local role authenticated;
select pg_temp.act_as('13000000-0000-4000-8000-000000000002', 'aal1');
select public.join_teacher_classroom((select v from m13 where k = 'code2'));
select public.join_teacher_classroom((select v from m13 where k = 'code2')); -- still pending: not a new request
commit;
do $$
begin
  if (select attempts from private.classroom_join_attempts where student_id = '13000000-0000-4000-8000-000000000002') <> 1 then
    raise exception 'Asking again while pending must not use another request';
  end if;
end $$;

begin;
set local role authenticated;
select pg_temp.act_as('a1111111-1111-4111-8111-111111111111', 'aal2');
select public.decide_classroom_join_request((select v::uuid from m13 where k = 'room2'), '13000000-0000-4000-8000-000000000002', false);
commit;

begin;
set local role authenticated;
select pg_temp.act_as('13000000-0000-4000-8000-000000000002', 'aal1');
do $$
declare rejected boolean := false; hint text;
begin
  begin perform public.join_teacher_classroom((select v from m13 where k = 'code2'));
  exception when sqlstate 'HH013' then rejected := true; get stacked diagnostics hint = pg_exception_hint; end;
  if not rejected then raise exception 'Asking again right after a rejection must wait 10 hours'; end if;
  if hint !~ '^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$' then raise exception 'The wait must say when it ends, got %', hint; end if;
  if not exists (select 1 from public.student_join_request_limits() where requests_left = 9 and retry_after > now() + interval '9 hours') then
    raise exception 'The student must see 9 requests left and when they may ask again';
  end if;
end $$;
commit;

-- Eleven hours later they may ask again; after ten requests in all, no more.
update private.classroom_join_attempts set last_rejected_at = now() - interval '11 hours'
where student_id = '13000000-0000-4000-8000-000000000002';
begin;
set local role authenticated;
select pg_temp.act_as('13000000-0000-4000-8000-000000000002', 'aal1');
select public.join_teacher_classroom((select v from m13 where k = 'code2'));
commit;
begin;
set local role authenticated;
select pg_temp.act_as('a1111111-1111-4111-8111-111111111111', 'aal2');
select public.decide_classroom_join_request((select v::uuid from m13 where k = 'room2'), '13000000-0000-4000-8000-000000000002', false);
commit;
update private.classroom_join_attempts set attempts = 10, last_rejected_at = now() - interval '11 hours'
where student_id = '13000000-0000-4000-8000-000000000002';
begin;
set local role authenticated;
select pg_temp.act_as('13000000-0000-4000-8000-000000000002', 'aal1');
do $$
declare rejected boolean := false;
begin
  begin perform public.join_teacher_classroom((select v from m13 where k = 'code2'));
  exception when sqlstate 'HH012' then rejected := true; end;
  if not rejected then raise exception 'An eleventh request to one classroom must be refused'; end if;
  -- Other classrooms have their own ten.
  perform public.join_teacher_classroom((select v from m13 where k = 'code3'));
end $$;
commit;

-- ----- Seventy students per classroom -----
begin;
set local role authenticated;
select pg_temp.act_as('13000000-0000-4000-8000-000000000003', 'aal1');
select public.join_teacher_classroom((select v from m13 where k = 'code3'));
commit;
-- Fill room 3 to 70 (student 1 is already in it).
insert into public.teacher_classroom_memberships (classroom_id, student_id)
select (select v::uuid from m13 where k = 'room3'), ('13000000-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid
from generate_series(4, 72) as i;
do $$
begin
  if (select count(*) from public.teacher_classroom_memberships where classroom_id = (select v::uuid from m13 where k = 'room3')) <> 70 then
    raise exception 'Room 3 should now hold 70 students';
  end if;
end $$;

begin;
set local role authenticated;
select pg_temp.act_as('a1111111-1111-4111-8111-111111111111', 'aal2');
do $$
declare rejected boolean := false;
begin
  begin perform public.decide_classroom_join_request((select v::uuid from m13 where k = 'room3'), '13000000-0000-4000-8000-000000000003', true);
  exception when sqlstate 'HH010' then rejected := true; end;
  if not rejected then raise exception 'A full classroom must refuse another approval'; end if;
end $$;
commit;

begin;
set local role authenticated;
select pg_temp.act_as('13000000-0000-4000-8000-000000000073', 'aal1');
do $$
declare rejected boolean := false;
begin
  begin perform public.join_teacher_classroom((select v from m13 where k = 'code3'));
  exception when sqlstate 'HH010' then rejected := true; end;
  if not rejected then raise exception 'A full classroom must refuse new requests'; end if;
end $$;
commit;

-- ----- Files: 10 MiB each, 200 MiB per teacher -----
do $$
declare rejected boolean := false; mid uuid;
begin
  delete from public.teacher_materials where teacher_id = 'a1111111-1111-4111-8111-111111111111';
  begin
    mid := gen_random_uuid();
    insert into public.teacher_materials (id, teacher_id, title, file_name, file_extension, mime_type, storage_path, size_bytes)
    values (mid, 'a1111111-1111-4111-8111-111111111111', 'Too big', 'big.pdf', 'pdf', 'application/pdf',
      'a1111111-1111-4111-8111-111111111111/' || mid || '.pdf', 10485761);
  exception when check_violation then rejected := true; end;
  if not rejected then raise exception 'A file over 10 MiB must be refused'; end if;

  for i in 1..20 loop
    mid := gen_random_uuid();
    insert into public.teacher_materials (id, teacher_id, title, file_name, file_extension, mime_type, storage_path, size_bytes)
    values (mid, 'a1111111-1111-4111-8111-111111111111', 'Handout ' || i, 'h.pdf', 'pdf', 'application/pdf',
      'a1111111-1111-4111-8111-111111111111/' || mid || '.pdf', 10485760);
  end loop;
  rejected := false;
  begin
    mid := gen_random_uuid();
    insert into public.teacher_materials (id, teacher_id, title, file_name, file_extension, mime_type, storage_path, size_bytes)
    values (mid, 'a1111111-1111-4111-8111-111111111111', 'One byte too many', 'h.cpp', 'cpp', 'text/plain',
      'a1111111-1111-4111-8111-111111111111/' || mid || '.cpp', 1);
  exception when sqlstate 'HH020' then rejected := true; end;
  if not rejected then raise exception 'A teacher must not store more than 200 MiB'; end if;
  delete from public.teacher_materials where teacher_id = 'a1111111-1111-4111-8111-111111111111';
  if (select file_size_limit from storage.buckets where id = 'teacher-materials') <> 10485760 then
    raise exception 'The bucket must refuse files over 10 MiB';
  end if;
end $$;

select 'Module 13 classroom and file rule assertions passed' as test_result;
