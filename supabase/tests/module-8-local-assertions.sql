-- Module 8 classroom enrollment and explicit lesson-sharing RLS checks.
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
end;
$$;
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'a1111111-1111-4111-8111-111111111111', true);
create temporary table test_invite_code(code text);
insert into test_invite_code select public.teacher_classroom_invite_code();
commit;
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'c3333333-3333-4333-8333-333333333333', true);
select public.join_teacher_classroom((select code from test_invite_code));
do $$ declare n integer; begin
  select count(*) into n from public.teacher_classroom_memberships;
  if n <> 1 then raise exception 'Student should see their own membership'; end if;
end $$;
commit;
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'a1111111-1111-4111-8111-111111111111', true);
update public.teacher_lessons set shared_at = now() where title = 'Teacher A private lesson';
commit;
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'c3333333-3333-4333-8333-333333333333', true);
do $$ declare n integer; begin
  select count(*) into n from public.teacher_lessons where title = 'Teacher A private lesson';
  if n <> 1 then raise exception 'Enrolled student should see explicitly shared lesson'; end if;
  select count(*) into n from public.teacher_lessons where title = 'Teacher B private lesson';
  if n <> 0 then raise exception 'Student must not see another teacher private lesson'; end if;
end $$;
rollback;
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'a1111111-1111-4111-8111-111111111111', true);
update public.teacher_lessons set shared_at = null where title = 'Teacher A private lesson';
commit;
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'c3333333-3333-4333-8333-333333333333', true);
do $$ declare n integer; begin
  select count(*) into n from public.teacher_lessons where title = 'Teacher A private lesson';
  if n <> 0 then raise exception 'Unsharing must revoke student access'; end if;
end $$;
rollback;
select 'Module 8 classroom sharing assertions passed' as test_result;
