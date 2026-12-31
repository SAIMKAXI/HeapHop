-- Module 17: the profile's country, and the admin figures (signup_country, account_settings_profile_country
-- and admin_stats_by_role). Runs after module 4, whose administrator it uses.

create or replace function pg_temp.act_as(p_user uuid, p_aal text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', p_user::text, true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', p_user, 'role', 'authenticated', 'aal', p_aal)::text, true);
end;
$$;
grant execute on function pg_temp.act_as(uuid, text) to authenticated;

create or replace function pg_temp.sign_up(p_n int, p_country text, p_university text) returns uuid language plpgsql as $$
declare new_id uuid := ('17000000-0000-4000-8000-' || lpad(p_n::text, 12, '0'))::uuid;
begin
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values ('00000000-0000-0000-0000-000000000000', new_id, 'authenticated', 'authenticated', 'm17-' || p_n || '@teacher-cms.local', '', now(),
    '{"provider":"email","providers":["email"]}',
    jsonb_strip_nulls(jsonb_build_object('full_name', 'Country Student', 'university', p_university, 'country_code', p_country)), now(), now());
  return new_id;
end;
$$;

delete from auth.users where email like 'm17-%@teacher-cms.local';
do $$
declare
  pk uuid := pg_temp.sign_up(1, 'pk', 'air university');
  abroad uuid := pg_temp.sign_up(2, 'GB', 'Air University');
  unknown_pk uuid := pg_temp.sign_up(3, 'PK', 'Module Seventeen College');
  no_country uuid := pg_temp.sign_up(4, null, 'Air University'); -- as a teacher made by an administrator
  unknown_abroad uuid := pg_temp.sign_up(5, 'US', 'Seventeen State College');
begin
  if not exists (select 1 from public.profiles where id = pk and country_code = 'PK' and university = 'Air University' and university_id is not null) then
    raise exception 'A Pakistani sign-up must store its country and match the catalogue';
  end if;
  if not exists (select 1 from public.profiles where id = abroad and country_code = 'GB' and university_id is null) then
    raise exception 'A university abroad must not match the Pakistani catalogue';
  end if;
  if not exists (select 1 from public.profiles where id = no_country and country_code is null and university_id is not null) then
    raise exception 'An account without a country must still be created and matched';
  end if;
  begin
    perform pg_temp.sign_up(6, 'ZZ', 'Air University');
    raise exception 'An unknown country code was accepted';
  exception when check_violation then null;
  end;
end $$;

-- A student changes the country together with the university, and nothing administrative.
begin;
set local role authenticated;
select pg_temp.act_as('17000000-0000-4000-8000-000000000001', 'aal1');
update public.profiles set country_code = 'GB' where id = '17000000-0000-4000-8000-000000000001';
do $$
begin
  if exists (select 1 from public.profiles where id = '17000000-0000-4000-8000-000000000001' and (university_id is not null or country_code <> 'GB')) then
    raise exception 'Changing the country must match the university again';
  end if;
  update public.profiles set country_code = 'PK' where id = '17000000-0000-4000-8000-000000000001';
  begin
    update public.profiles set role = 'admin' where id = '17000000-0000-4000-8000-000000000001';
    raise exception 'A student changed their own role';
  exception when insufficient_privilege then null;
  end;
end $$;
commit;

-- The admin figures: roles, grouped universities, and only Pakistani spellings to review.
begin;
set local role authenticated;
select pg_temp.act_as('f6666666-6666-4666-8666-666666666666', 'aal2');
do $$
declare s jsonb := public.admin_stats();
begin
  if (select sum((r ->> 'count')::int) from jsonb_array_elements(s -> 'by_role') r) is distinct from (s ->> 'users')::int then
    raise exception 'by_role must add up to every account';
  end if;
  if not s -> 'to_review' @> '[{"spelling":"Module Seventeen College"}]' or s -> 'to_review' @> '[{"spelling":"Seventeen State College"}]' then
    raise exception 'Only unmatched Pakistani universities belong in the review list';
  end if;
  if not s -> 'by_university' @> '[{"university":"Air University","listed":true}]'
    or not s -> 'by_university' @> '[{"university":"Module Seventeen College","listed":false}]' then
    raise exception 'Universities must be grouped by their matched name and say whether they are listed';
  end if;
end $$;
rollback;
delete from auth.users where email like 'm17-%@teacher-cms.local';
