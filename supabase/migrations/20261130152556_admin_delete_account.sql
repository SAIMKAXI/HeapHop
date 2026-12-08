-- Admin account deletion, guarded by the admin re-entering their own password.

-- private.password_matches(pw): true only when pw is the CALLER'S OWN login password. It is scoped
-- to auth.uid(), so it can never test anyone else's password, and it compares against the stored
-- bcrypt hash with pgcrypto's crypt(). The server rate-limits calls to it.
create or replace function private.password_matches(pw text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from auth.users u
    where u.id = (select auth.uid())
      and u.encrypted_password = extensions.crypt(pw, u.encrypted_password)
  );
$$;
revoke all on function private.password_matches(text) from public, anon;
grant execute on function private.password_matches(text) to authenticated;

-- public.admin_delete_user(target): permanently delete a user. Admins only, and never yourself.
-- Deleting the auth.users row cascades to the profile (profiles.id references auth.users on delete
-- cascade) and to that user's sessions, identities and MFA factors.
create or replace function public.admin_delete_user(target uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'not allowed' using errcode = '42501'; end if;
  if target = (select auth.uid()) then raise exception 'admins cannot delete themselves' using errcode = '22023'; end if;
  delete from auth.users where id = target;
  if not found then raise exception 'no such user' using errcode = 'P0002'; end if;
end;
$$;
revoke all on function public.admin_delete_user(uuid) from public, anon;
grant execute on function public.admin_delete_user(uuid) to authenticated;
