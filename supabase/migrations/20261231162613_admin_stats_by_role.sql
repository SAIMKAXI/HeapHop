-- Exact role totals for the admin analytics panels, beside the existing figures. Universities are
-- still grouped by the matched name, and unmatched spellings are still listed for review. Only
-- Pakistani names can be reviewed: other countries have no catalogue to match against.
-- Keep the public RPC as SECURITY INVOKER; privileged reads stay in the private function.

create or replace function private.rpc_admin_stats() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'not allowed' using errcode = '42501'; end if;
  return jsonb_build_object(
    'users', (select count(*) from public.profiles),
    'disabled', (select count(*) from public.profiles where disabled),
    'last_7_days', (select count(*) from public.profiles where created_at > now() - interval '7 days'),
    'signups_by_day', coalesce((select jsonb_agg(jsonb_build_object('day', d, 'count', c) order by d)
      from (select date_trunc('day', created_at)::date d, count(*) c from public.profiles
            where created_at > now() - interval '30 days' group by 1) t), '[]'::jsonb),
    'by_university', coalesce((select jsonb_agg(jsonb_build_object('university', n, 'count', c, 'listed', l) order by c desc, n)
      from (select coalesce(max(u.name), mode() within group (order by p.university)) n, count(*) c,
                   bool_or(p.university_id is not null or coalesce(p.country_code, 'PK') <> 'PK') l
            from public.profiles p left join public.universities u on u.id = p.university_id
            group by coalesce(p.university_id::text, 'k:' || private.uni_key(p.university))
            order by 2 desc limit 50) t), '[]'::jsonb),
    'to_review', coalesce((select jsonb_agg(jsonb_build_object('spelling', s, 'count', c) order by c desc, s)
      from (select mode() within group (order by university) s, count(*) c
            from public.profiles where university_id is null and coalesce(country_code, 'PK') = 'PK'
            group by private.uni_key(university) order by 2 desc limit 50) t), '[]'::jsonb),
    'by_role', coalesce((select jsonb_agg(jsonb_build_object('role', role, 'count', c)
      order by case role when 'student' then 1 when 'teacher' then 2 when 'admin' then 3 else 4 end, role)
      from (select role::text as role, count(*) c from public.profiles group by role) t), '[]'::jsonb)
  );
end;
$$;

revoke all on function private.rpc_admin_stats() from public, anon;
grant execute on function private.rpc_admin_stats() to authenticated, service_role;
