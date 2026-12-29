-- Store the country selected during registration without guessing the country
-- of existing accounts. New student sign-ups validate this before Auth is called.
-- The database independently validates ISO country codes and requires one for public
-- sign-ups, so calling Supabase Auth directly cannot skip the country field.
alter table public.profiles
  add column country_code text,
  add constraint profiles_country_code_ok
    check (country_code is null or country_code = any (array[
'AD','AE','AF','AG','AI','AL','AM','AO','AQ','AR','AS','AT','AU','AW','AX','AZ',
'BA','BB','BD','BE','BF','BG','BH','BI','BJ','BL','BM','BN','BO','BQ','BR','BS','BT','BV','BW','BY','BZ',
'CA','CC','CD','CF','CG','CH','CI','CK','CL','CM','CN','CO','CR','CU','CV','CW','CX','CY','CZ',
'DE','DJ','DK','DM','DO','DZ','EC','EE','EG','EH','ER','ES','ET','FI','FJ','FK','FM','FO','FR',
'GA','GB','GD','GE','GF','GG','GH','GI','GL','GM','GN','GP','GQ','GR','GS','GT','GU','GW','GY',
'HK','HM','HN','HR','HT','HU','ID','IE','IL','IM','IN','IO','IQ','IR','IS','IT','JE','JM','JO','JP',
'KE','KG','KH','KI','KM','KN','KP','KR','KW','KY','KZ','LA','LB','LC','LI','LK','LR','LS','LT','LU','LV','LY',
'MA','MC','MD','ME','MF','MG','MH','MK','ML','MM','MN','MO','MP','MQ','MR','MS','MT','MU','MV','MW','MX','MY','MZ',
'NA','NC','NE','NF','NG','NI','NL','NO','NP','NR','NU','NZ','OM','PA','PE','PF','PG','PH','PK','PL','PM','PN','PR','PS','PT','PW','PY',
'QA','RE','RO','RS','RU','RW','SA','SB','SC','SD','SE','SG','SH','SI','SJ','SK','SL','SM','SN','SO','SR','SS','ST','SV','SX','SY','SZ',
'TC','TD','TF','TG','TH','TJ','TK','TL','TM','TN','TO','TR','TT','TV','TW','TZ','UA','UG','UM','US','UY','UZ',
'VA','VC','VE','VG','VI','VN','VU','WF','WS','YE','YT','ZA','ZM','ZW','XK'
    ]::text[]));

-- Preserve the profile-creation trigger while copying country from Auth metadata.
-- Admin-created teacher accounts carry the protected app_metadata flag
-- must_change_password=true; those may omit a country until the teacher updates it.
create or replace function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  country text := upper(btrim(coalesce(new.raw_user_meta_data ->> 'country_code', '')));
  admin_created_teacher boolean := new.raw_app_meta_data ->> 'must_change_password' = 'true';
begin
  if not admin_created_teacher and country = '' then
    raise exception 'country is required for new accounts' using errcode = '23514';
  end if;

  insert into public.profiles (id, full_name, university, email, country_code)
  values (
    new.id,
    btrim(coalesce(new.raw_user_meta_data ->> 'full_name', '')),
    btrim(coalesce(new.raw_user_meta_data ->> 'university', '')),
    lower(new.email),
    nullif(country, '')
  );
  return new;
end;
$$;

-- The current seeded catalogue is HEC/Pakistan-only. Match it only when the
-- profile's country is Pakistan (or NULL for legacy/admin-created profiles).
-- Other countries keep their institution text until their own catalogue is loaded.
create or replace function private.resolve_university() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  full_key text := private.uni_key(new.university);
  short_key text := private.uni_short_key(new.university);
  hit record;
begin
  if new.country_code is not null and new.country_code <> 'PK' then
    new.university_id := null;
    return new;
  end if;

  select u.id, u.name into hit
  from private.university_keys k
  join public.universities u on u.id = k.university_id
  where k.key in (full_key, short_key)
  order by (k.key = full_key) desc
  limit 1;

  if found then
    new.university_id := hit.id;
    new.university := hit.name;
  else
    new.university_id := null;
  end if;
  return new;
end;
$$;
