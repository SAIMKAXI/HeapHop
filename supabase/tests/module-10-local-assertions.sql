-- Module 10: an administrator-issued initial password cannot access teacher CMS resources.
-- The same account regains normal teacher access only after the trusted Auth app_metadata flag clears.

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'a1111111-1111-4111-8111-111111111111', true);
select set_config(
  'request.jwt.claims',
  '{"sub":"a1111111-1111-4111-8111-111111111111","role":"authenticated","aal":"aal2","app_metadata":{"must_change_password":true}}',
  true
);
do $$
declare
  n integer;
  rejected boolean;
begin
  if private.teacher_password_ready() then
    raise exception 'Teacher with initial-password marker must not be password-ready';
  end if;

  select count(*) into n from public.teacher_workspaces;
  if n <> 0 then raise exception 'Initial-password teacher must not read their workspace'; end if;
  select count(*) into n from public.teacher_lessons;
  if n <> 0 then raise exception 'Initial-password teacher must not read private lesson drafts'; end if;
  select count(*) into n from public.teacher_classrooms;
  if n <> 0 then raise exception 'Initial-password teacher must not read classroom details'; end if;
  select count(*) into n from public.teacher_classroom_memberships;
  if n <> 0 then raise exception 'Initial-password teacher must not read the classroom roster'; end if;
  select count(*) into n from public.teacher_materials;
  if n <> 0 then raise exception 'Initial-password teacher must not read private materials'; end if;

  rejected := false;
  begin
    perform * from public.teacher_classrooms_overview();
  exception when sqlstate '42501' then
    rejected := true;
  end;
  if not rejected then raise exception 'Initial-password teacher must not call the invite-code RPC'; end if;

  rejected := false;
  begin
    perform public.rotate_teacher_classroom_code((select c.id from public.teacher_classrooms c limit 1), 7);
  exception when sqlstate '42501' then
    rejected := true;
  end;
  if not rejected then raise exception 'Initial-password teacher must not rotate the classroom invite code'; end if;

  rejected := false;
  begin
    perform * from public.teacher_classroom_rosters();
    rejected := false;
  exception when sqlstate '42501' then
    rejected := true;
  end;
  if not rejected then raise exception 'Initial-password teacher must not call the roster RPC'; end if;
end
$$;
commit;

-- Simulate the fresh JWT issued after the teacher changes their password and logs in again.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'a1111111-1111-4111-8111-111111111111', true);
select set_config(
  'request.jwt.claims',
  '{"sub":"a1111111-1111-4111-8111-111111111111","role":"authenticated","aal":"aal2","app_metadata":{"must_change_password":false}}',
  true
);
do $$
declare
  n integer;
  invite_code text;
begin
  if not private.teacher_password_ready() then
    raise exception 'Teacher must become password-ready after the flag is cleared';
  end if;
  select count(*) into n from public.teacher_workspaces;
  if n <> 1 then raise exception 'Teacher must regain their own workspace after password change'; end if;
  select count(*) into n from public.teacher_lessons;
  if n < 1 then raise exception 'Teacher must regain their private lesson drafts after password change'; end if;
  select count(*) into n from public.teacher_classrooms;
  if n <> 1 then raise exception 'Teacher must regain their own classroom after password change'; end if;
  select count(*) into n from public.teacher_materials;
  if n < 1 then raise exception 'Teacher must regain their own materials after password change'; end if;
  select join_code into invite_code from public.teacher_classrooms_overview() limit 1;
  if invite_code is null or length(invite_code) <> 10 then
    raise exception 'Teacher must regain the classroom invite-code RPC after password change';
  end if;
  if public.rotate_teacher_classroom_code((select classroom_id from public.teacher_classrooms_overview() limit 1), 7) = invite_code then
    raise exception 'Classroom invite-code rotation must generate a new code';
  end if;
  if length((select join_code from public.teacher_classrooms_overview() limit 1)) <> 10 then
    raise exception 'Teacher must be able to retrieve the rotated classroom invite code';
  end if;
  select count(*) into n from public.teacher_classroom_rosters();
  if n <> 1 then raise exception 'Teacher must regain the own-classroom roster RPC after password change'; end if;
end
$$;
commit;

select 'Module 10 first-login password gate assertions passed' as test_result;
