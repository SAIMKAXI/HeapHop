-- Module 12: security clean-up.
-- Removed RPCs, no .txt materials, two-factor recovery, and owner-privileged RPCs kept out of the
-- exposed schema. Runs after modules 3-11 against the same disposable database.
-- Admin: f6666666-... (module 4). Teacher A: a1111111-... (module 3, no classrooms left after module 11). Teacher B: b2222222-...

create or replace function pg_temp.act_as(p_user uuid, p_aal text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', p_user::text, true);
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', p_user, 'role', 'authenticated', 'aal', p_aal,
      'session_id', '0e000000-0000-4000-8000-000000000001')::text, true);
end;
$$;
grant execute on function pg_temp.act_as(uuid, text) to authenticated;

-- ----- Removed and moved functions -----
do $$
begin
  if to_regprocedure('public.teacher_classroom_invite_code()') is not null
     or to_regprocedure('public.rotate_teacher_classroom_invite_code()') is not null
     or to_regprocedure('public.teacher_classroom_roster()') is not null
     or to_regprocedure('private.student_in_teacher_classroom(uuid)') is not null
     or to_regprocedure('private.student_can_read_teacher_materials(uuid)') is not null then
    raise exception 'Superseded classroom functions must be removed';
  end if;
  if exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prosecdef
      and (has_function_privilege('authenticated', p.oid, 'EXECUTE') or has_function_privilege('anon', p.oid, 'EXECUTE'))
  ) then
    raise exception 'No owner-privileged function in public may be callable by signed-in or anonymous users';
  end if;
  if exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('public', 'private') and p.proname like 'rpc\_%'
      and has_function_privilege('anon', p.oid, 'EXECUTE')
  ) then
    raise exception 'Anonymous users must not call any RPC';
  end if;
  if to_regprocedure('public.teacher_classrooms_overview()') is null
     or to_regprocedure('private.rpc_teacher_classrooms_overview()') is null then
    raise exception 'RPC wrappers must keep their public names';
  end if;
  if has_table_privilege('authenticated', 'private.mfa_recovery_codes', 'SELECT') then
    raise exception 'Recovery code hashes must not be readable';
  end if;
end;
$$;

-- ----- Wrappers behave like the original RPCs -----
begin;
set local role authenticated;
select pg_temp.act_as('b2222222-2222-4222-8222-222222222222', 'aal2');
do $$
declare n integer;
begin
  select count(*) into n from public.teacher_classrooms_overview();
  if n < 1 then raise exception 'Teacher must still read their classrooms through the wrapper'; end if;
end;
$$;
commit;

begin;
set local role authenticated;
select pg_temp.act_as('a1111111-1111-4111-8111-111111111111', 'aal1');
do $$
declare rejected boolean := false;
begin
  begin
    perform * from public.teacher_classrooms_overview();
  exception when sqlstate '42501' then rejected := true;
  end;
  if not rejected then raise exception 'An aal1 teacher must still be refused through the wrapper'; end if;
end;
$$;
commit;

-- ----- .txt materials are gone and refused -----
do $$
declare rejected boolean := false;
begin
  if exists (select 1 from public.teacher_materials where file_extension = 'txt') then
    raise exception 'Existing .txt materials must be deleted';
  end if;
  begin
    insert into public.teacher_materials (id, teacher_id, title, file_name, file_extension, mime_type, storage_path, size_bytes)
    values ('12121212-1212-4121-8121-121212121212', 'a1111111-1111-4111-8111-111111111111', 'Notes', 'notes.txt', 'txt', 'text/plain',
      'a1111111-1111-4111-8111-111111111111/12121212-1212-4121-8121-121212121212.txt', 10);
  exception when check_violation then rejected := true;
  end;
  if not rejected then raise exception '.txt materials must be refused'; end if;
end;
$$;

-- ----- Admin recovery codes -----
insert into auth.sessions (id, user_id) values
  ('0e000000-0000-4000-8000-000000000001', 'f6666666-6666-4666-8666-666666666666'),
  ('0e000000-0000-4000-8000-000000000002', 'f6666666-6666-4666-8666-666666666666'),
  ('0e000000-0000-4000-8000-000000000003', 'a1111111-1111-4111-8111-111111111111');
insert into auth.mfa_factors (id, user_id, friendly_name, factor_type, status, created_at, updated_at) values
  (gen_random_uuid(), 'f6666666-6666-4666-8666-666666666666', 'm12 admin', 'totp', 'verified', now(), now()),
  (gen_random_uuid(), 'a1111111-1111-4111-8111-111111111111', 'm12 teacher', 'totp', 'verified', now(), now());

-- Only an admin in a two-factor session may create codes.
begin;
set local role authenticated;
select pg_temp.act_as('f6666666-6666-4666-8666-666666666666', 'aal1');
do $$
declare rejected boolean := false;
begin
  begin
    perform public.replace_mfa_recovery_codes(array['AAAAAAAAAA','BBBBBBBBBB','CCCCCCCCCC','DDDDDDDDDD','EEEEEEEEEE','FFFFFFFFFF','GGGGGGGGGG','HHHHHHHHHH','JJJJJJJJJJ','KKKKKKKKKK']);
  exception when sqlstate '42501' then rejected := true;
  end;
  if not rejected then raise exception 'An aal1 admin must not replace recovery codes'; end if;
end;
$$;
commit;

begin;
set local role authenticated;
select pg_temp.act_as('f6666666-6666-4666-8666-666666666666', 'aal2');
select public.replace_mfa_recovery_codes(array['AAAAAAAAAA','BBBBBBBBBB','CCCCCCCCCC','DDDDDDDDDD','EEEEEEEEEE','FFFFFFFFFF','GGGGGGGGGG','HHHHHHHHHH','JJJJJJJJJJ','KKKKKKKKKK']);
do $$
begin
  if public.mfa_recovery_codes_left() <> 10 then raise exception 'The admin must have ten recovery codes'; end if;
end;
$$;
commit;

-- A teacher cannot use recovery codes (teachers are reset by the admin instead).
begin;
set local role authenticated;
select pg_temp.act_as('a1111111-1111-4111-8111-111111111111', 'aal1');
do $$
declare rejected boolean := false;
begin
  begin
    perform public.use_mfa_recovery_code('AAAAA-AAAAA');
  exception when sqlstate '42501' then rejected := true;
  end;
  if not rejected then raise exception 'Teachers must not use recovery codes'; end if;
end;
$$;
commit;

-- The admin (password only) uses a code: wrong codes fail, a right one removes the authenticator
-- and every other session.
begin;
set local role authenticated;
select pg_temp.act_as('f6666666-6666-4666-8666-666666666666', 'aal1');
do $$
begin
  if public.use_mfa_recovery_code('ZZZZZ-ZZZZZ') then raise exception 'A wrong recovery code must fail'; end if;
  if not public.use_mfa_recovery_code('bbbbb-bbbbb') then raise exception 'A right code must work in any letter case'; end if;
  if public.use_mfa_recovery_code('BBBBB-BBBBB') then raise exception 'Every recovery code is used once'; end if;
end;
$$;
commit;

do $$
begin
  if exists (select 1 from auth.mfa_factors where user_id = 'f6666666-6666-4666-8666-666666666666') then
    raise exception 'A recovery code must remove the admin authenticator';
  end if;
  if (select count(*) from auth.sessions where user_id = 'f6666666-6666-4666-8666-666666666666') <> 1 then
    raise exception 'A recovery code must end every other admin session and keep the current one';
  end if;
  if exists (select 1 from private.mfa_recovery_codes where user_id = 'f6666666-6666-4666-8666-666666666666') then
    raise exception 'Unused codes must be cleared until the new authenticator is set up';
  end if;
  if not exists (select 1 from public.audit_log where action = 'mfa.recovery_code_used') then
    raise exception 'Using a recovery code must be audited';
  end if;
end;
$$;

-- Five wrong codes in an hour lock recovery.
delete from private.mfa_recovery_failures;
begin;
set local role authenticated;
select pg_temp.act_as('f6666666-6666-4666-8666-666666666666', 'aal1');
do $$
declare rejected boolean := false;
begin
  for i in 1..5 loop perform public.use_mfa_recovery_code('WRONG' || i); end loop;
  begin
    perform public.use_mfa_recovery_code('WRONG6');
  exception when sqlstate '54000' then rejected := true;
  end;
  if not rejected then raise exception 'Recovery attempts must be limited'; end if;
end;
$$;
commit;
delete from private.mfa_recovery_failures;

-- ----- The admin resets a teacher -----
begin;
set local role authenticated;
select pg_temp.act_as('a1111111-1111-4111-8111-111111111111', 'aal2');
do $$
declare rejected boolean := false;
begin
  begin
    perform public.admin_reset_teacher_mfa('a1111111-1111-4111-8111-111111111111');
  exception when sqlstate '42501' then rejected := true;
  end;
  if not rejected then raise exception 'Teachers must not reset two-factor sign-in'; end if;
end;
$$;
commit;

begin;
set local role authenticated;
select pg_temp.act_as('f6666666-6666-4666-8666-666666666666', 'aal2');
select public.admin_reset_teacher_mfa('a1111111-1111-4111-8111-111111111111');
do $$
declare rejected boolean := false;
begin
  begin
    perform public.admin_reset_teacher_mfa('f6666666-6666-4666-8666-666666666666');
  exception when sqlstate 'P0002' then rejected := true;
  end;
  if not rejected then raise exception 'Only teacher accounts may be reset'; end if;
end;
$$;
commit;

do $$
begin
  if exists (select 1 from auth.mfa_factors where user_id = 'a1111111-1111-4111-8111-111111111111')
     or exists (select 1 from auth.sessions where user_id = 'a1111111-1111-4111-8111-111111111111') then
    raise exception 'A reset must remove the teacher authenticator and sign them out everywhere';
  end if;
  if not exists (select 1 from public.audit_log where action = 'teacher.mfa_reset') then
    raise exception 'A teacher reset must be audited';
  end if;
end;
$$;

delete from auth.sessions where id::text like '0e000000-%';

select 'Module 12 security clean-up assertions passed' as test_result;
