-- Resolve pgcrypto explicitly because this SECURITY DEFINER function pins an empty search_path.
-- Without the schema qualification, successful classroom invite rotation fails at runtime.
create or replace function public.rotate_teacher_classroom_invite_code()
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  result text;
begin
  if not (select private.teacher_password_ready()) then
    raise exception 'change your initial password first' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid())
      and p.role = 'teacher'::public.app_role
      and not p.disabled
  ) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  update public.teacher_classrooms
  set join_code = upper(substr(encode(extensions.gen_random_bytes(8), 'hex'), 1, 10))
  where teacher_id = (select auth.uid())
  returning join_code into result;
  if result is null then
    raise exception 'classroom unavailable' using errcode = 'P0002';
  end if;
  return result;
end;
$$;

revoke all on function public.rotate_teacher_classroom_invite_code() from public, anon;
grant execute on function public.rotate_teacher_classroom_invite_code() to authenticated;
