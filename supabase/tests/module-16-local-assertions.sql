-- Module 16: lesson progress and saved programs
-- (20261227062000_lesson_progress_and_saved_programs.sql). Runs after module 15, whose accounts it uses.

create or replace function pg_temp.act_as(p_user uuid, p_aal text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', p_user::text, true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', p_user, 'role', 'authenticated', 'aal', p_aal)::text, true);
end;
$$;
grant execute on function pg_temp.act_as(uuid, text) to authenticated;

-- Teacher A's classroom with two students, one shared lesson and one private lesson.
insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
select '00000000-0000-0000-0000-000000000000', ('16000000-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid, 'authenticated', 'authenticated',
  'm16-student-' || i || '@teacher-cms.local', '', now(), '{"provider":"email","providers":["email"]}',
  jsonb_build_object('full_name', 'Progress Student ' || i, 'university', 'Air University'), now(), now()
from generate_series(1, 3) as i
on conflict (id) do nothing;
delete from public.teacher_classrooms where teacher_id = 'a1111111-1111-4111-8111-111111111111';
insert into public.teacher_classrooms (id, teacher_id, name, join_code)
values ('16aaaaaa-0000-4000-8000-000000000001', 'a1111111-1111-4111-8111-111111111111', 'M16 room', 'ABCDEF1616');
insert into public.teacher_classroom_memberships (classroom_id, student_id) values
  ('16aaaaaa-0000-4000-8000-000000000001', '16000000-0000-4000-8000-000000000001'),
  ('16aaaaaa-0000-4000-8000-000000000001', '16000000-0000-4000-8000-000000000002');
insert into public.teacher_lessons (id, teacher_id, title, topic, code) values
  ('16bbbbbb-0000-4000-8000-000000000001', 'a1111111-1111-4111-8111-111111111111', 'Shared lesson', 'lists', 'int main() { return 0; }'),
  ('16bbbbbb-0000-4000-8000-000000000002', 'a1111111-1111-4111-8111-111111111111', 'Private lesson', 'lists', 'int main() { return 0; }');
insert into public.teacher_classroom_lesson_shares (classroom_id, lesson_id)
values ('16aaaaaa-0000-4000-8000-000000000001', '16bbbbbb-0000-4000-8000-000000000001');

do $$
declare t text; right_ text;
begin
  foreach t in array array['public.lesson_progress', 'public.saved_programs'] loop
    foreach right_ in array array['INSERT', 'UPDATE', 'DELETE', 'TRUNCATE'] loop
      if has_table_privilege('authenticated', t, right_) then raise exception 'Clients must not % %', right_, t; end if;
    end loop;
    if has_table_privilege('anon', t, 'SELECT') then raise exception 'Visitors must not read %', t; end if;
  end loop;
end $$;

-- ----- Progress -----
begin;
set local role authenticated;
do $$
declare refused boolean; first_open timestamptz; first_finish timestamptz;
begin
  -- Finishing without an earlier "opened" records both; opening again later changes nothing.
  perform pg_temp.act_as('16000000-0000-4000-8000-000000000001', 'aal1');
  perform public.record_lesson_progress('16bbbbbb-0000-4000-8000-000000000001', false);
  if exists (select 1 from public.lesson_progress where finished_at is not null) then raise exception 'Opening is not finishing'; end if;
  perform public.record_lesson_progress('16bbbbbb-0000-4000-8000-000000000001', true);
  select opened_at, finished_at into first_open, first_finish from public.lesson_progress;
  if first_finish is null then raise exception 'Finishing must be recorded'; end if;
  perform public.record_lesson_progress('16bbbbbb-0000-4000-8000-000000000001', false);
  if not exists (select 1 from public.lesson_progress where opened_at = first_open and finished_at = first_finish) then
    raise exception 'Opening a finished lesson again must keep the record';
  end if;

  -- Not a lesson this student can read.
  refused := false;
  begin perform public.record_lesson_progress('16bbbbbb-0000-4000-8000-000000000002', true);
  exception when no_data_found then refused := true; end;
  if not refused then raise exception 'Progress on an unshared lesson must be refused'; end if;
  perform pg_temp.act_as('16000000-0000-4000-8000-000000000003', 'aal1');
  refused := false;
  begin perform public.record_lesson_progress('16bbbbbb-0000-4000-8000-000000000001', true);
  exception when no_data_found then refused := true; end;
  if not refused then raise exception 'A student outside the classroom must be refused'; end if;

  -- Students see their own progress only, and never the teacher's view.
  perform pg_temp.act_as('16000000-0000-4000-8000-000000000002', 'aal1');
  if exists (select 1 from public.lesson_progress) then raise exception 'Another student''s progress must stay hidden'; end if;
  refused := false;
  begin perform public.classroom_lesson_progress('16aaaaaa-0000-4000-8000-000000000001');
  exception when insufficient_privilege then refused := true; end;
  if not refused then raise exception 'Students must not read the class''s progress'; end if;

  -- The owner sees it with two-factor sign-in only; another teacher sees nothing.
  perform pg_temp.act_as('a1111111-1111-4111-8111-111111111111', 'aal2');
  if (select count(*) from public.classroom_lesson_progress('16aaaaaa-0000-4000-8000-000000000001')
      where student_id = '16000000-0000-4000-8000-000000000001' and finished_at is not null) <> 1 then
    raise exception 'The teacher must see their student''s progress';
  end if;
  if exists (select 1 from public.lesson_progress) then raise exception 'Teachers must not read the table itself'; end if;
  perform pg_temp.act_as('a1111111-1111-4111-8111-111111111111', 'aal1');
  refused := false;
  begin perform public.classroom_lesson_progress('16aaaaaa-0000-4000-8000-000000000001');
  exception when insufficient_privilege then refused := true; end;
  if not refused then raise exception 'Teachers need a two-factor session'; end if;
  perform pg_temp.act_as('15000000-0000-4000-8000-000000000001', 'aal2');
  if exists (select 1 from public.classroom_lesson_progress('16aaaaaa-0000-4000-8000-000000000001')) then
    raise exception 'Another teacher must not see the class''s progress';
  end if;
end $$;
commit;

-- A student who left the classroom is no longer shown to the teacher.
begin;
delete from public.teacher_classroom_memberships where student_id = '16000000-0000-4000-8000-000000000001';
set local role authenticated;
select pg_temp.act_as('a1111111-1111-4111-8111-111111111111', 'aal2');
do $$ begin
  if exists (select 1 from public.classroom_lesson_progress('16aaaaaa-0000-4000-8000-000000000001')) then
    raise exception 'Progress of a student who left must be hidden';
  end if;
end $$;
rollback;

-- ----- Saved programs -----
begin;
set local role authenticated;
do $$
declare refused boolean; v integer;
begin
  perform pg_temp.act_as('16000000-0000-4000-8000-000000000001', 'aal1');
  if public.save_program('my:first', 'Mine', 'int main() {}', null) <> 1 then raise exception 'A new program starts at version 1'; end if;
  if public.save_program('my:first', 'Mine', 'int main() { return 1; }', 1) <> 2 then raise exception 'A save raises the version'; end if;
  -- An older copy, or a new program with the same id, never overwrites.
  if public.save_program('my:first', 'Stale', 'old', 1) is not null then raise exception 'A stale save must be refused'; end if;
  if public.save_program('my:first', 'Other', 'other', null) is not null then raise exception 'A second "new" program must be refused'; end if;
  if not exists (select 1 from public.saved_programs where title = 'Mine' and code = 'int main() { return 1; }' and version = 2) then
    raise exception 'The newest save must be kept';
  end if;

  foreach v in array array[1, 2, 3] loop
    refused := false;
    begin
      perform public.save_program(case v when 1 then 'x' else 'my:' || v end, case v when 2 then '' else 'T' end, repeat('x', case v when 3 then 100001 else 1 end), null);
    exception when check_violation then refused := true; end;
    if not refused then raise exception 'Bad id, empty title or oversized code must be refused (%)', v; end if;
  end loop;

  -- The same id in another account is another program, and accounts do not see each other's.
  perform pg_temp.act_as('16000000-0000-4000-8000-000000000002', 'aal1');
  if exists (select 1 from public.saved_programs) then raise exception 'Programs are private'; end if;
  perform public.save_program('my:first', 'Theirs', 'int main() {}', null);
  perform public.delete_program('my:first');
  perform pg_temp.act_as('16000000-0000-4000-8000-000000000001', 'aal1');
  if (select count(*) from public.saved_programs) <> 1 then raise exception 'Deleting must touch the own program only'; end if;

  -- Not the student's teacher either.
  perform pg_temp.act_as('a1111111-1111-4111-8111-111111111111', 'aal2');
  if exists (select 1 from public.saved_programs) then raise exception 'Teachers must not see saved programs'; end if;
  -- Staff need a two-factor session here as well.
  perform pg_temp.act_as('a1111111-1111-4111-8111-111111111111', 'aal1');
  refused := false;
  begin perform public.save_program('my:t', 'T', 'x', null); exception when insufficient_privilege then refused := true; end;
  if not refused then raise exception 'Staff without two-factor sign-in must be refused'; end if;

  -- The limit on how many.
  perform pg_temp.act_as('16000000-0000-4000-8000-000000000003', 'aal1');
  for i in 1..100 loop perform public.save_program('my:' || i, 'P', 'x', null); end loop;
  refused := false;
  begin perform public.save_program('my:101', 'P', 'x', null); exception when sqlstate 'HH020' then refused := true; end;
  if not refused then raise exception 'The 101st program must be refused'; end if;
  if public.save_program('my:100', 'P', 'y', 1) <> 2 then raise exception 'Existing programs can still be saved at the limit'; end if;
end $$;
commit;

-- A disabled account neither reads nor saves.
begin;
update public.profiles set disabled = true where id = '16000000-0000-4000-8000-000000000001';
set local role authenticated;
select pg_temp.act_as('16000000-0000-4000-8000-000000000001', 'aal1');
do $$
declare refused boolean := false;
begin
  if exists (select 1 from public.saved_programs) then raise exception 'A disabled account must not read programs'; end if;
  begin perform public.save_program('my:z', 'Z', 'x', null); exception when insufficient_privilege then refused := true; end;
  if not refused then raise exception 'A disabled account must not save'; end if;
end $$;
rollback;

-- Deleting an account removes both.
do $$ begin
  delete from auth.users where id = '16000000-0000-4000-8000-000000000001';
  if exists (select 1 from public.saved_programs where user_id = '16000000-0000-4000-8000-000000000001')
    or exists (select 1 from public.lesson_progress where student_id = '16000000-0000-4000-8000-000000000001') then
    raise exception 'Deleting an account must delete its programs and progress';
  end if;
end $$;
