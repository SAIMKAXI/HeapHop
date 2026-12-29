-- Store the country selected during registration without guessing the country
-- of existing accounts. New student sign-ups validate this before Auth is called.
alter table public.profiles
  add column country_code text,
  add constraint profiles_country_code_ok
    check (country_code is null or country_code ~ '^[A-Z]{2}$');

-- Preserve the profile-creation trigger while copying country from Auth metadata.
-- Admin-created teacher accounts may omit it, so NULL remains valid for those accounts
-- and for existing profiles.
create or replace function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, full_name, university, email, country_code)
  values (
    new.id,
    btrim(coalesce(new.raw_user_meta_data ->> 'full_name', '')),
    btrim(coalesce(new.raw_user_meta_data ->> 'university', '')),
    lower(new.email),
    nullif(upper(btrim(coalesce(new.raw_user_meta_data ->> 'country_code', ''))), '')
  );
  return new;
end;
$$;
