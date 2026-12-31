-- Profile country is user-editable as part of the profile (university and country
-- must always be saved together). The authenticated role still cannot change email,
-- role, disabled state or any administrative columns.
grant update (country_code) on public.profiles to authenticated;

-- Re-run university resolution when country changes too. A name that matches the
-- Pakistani HEC catalogue must not remain linked after an account changes country.
drop trigger if exists profiles_resolve_university on public.profiles;
create trigger profiles_resolve_university
  before insert or update of university, country_code on public.profiles
  for each row execute function private.resolve_university();
