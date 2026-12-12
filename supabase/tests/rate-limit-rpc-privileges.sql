-- Regression guard: only service_role can call the SECURITY DEFINER rate limiter.
do $$
begin
  if has_function_privilege('anon', 'public.rate_limit_hit(text,integer,integer)', 'EXECUTE') then
    raise exception 'anon must not execute public.rate_limit_hit';
  end if;
  if has_function_privilege('authenticated', 'public.rate_limit_hit(text,integer,integer)', 'EXECUTE') then
    raise exception 'authenticated must not execute public.rate_limit_hit';
  end if;
  if not has_function_privilege('service_role', 'public.rate_limit_hit(text,integer,integer)', 'EXECUTE') then
    raise exception 'service_role must execute public.rate_limit_hit';
  end if;

  if to_regprocedure('public.rls_auto_enable()') is not null then
    if has_function_privilege('anon', 'public.rls_auto_enable()', 'EXECUTE') then
      raise exception 'anon must not execute public.rls_auto_enable';
    end if;
    if has_function_privilege('authenticated', 'public.rls_auto_enable()', 'EXECUTE') then
      raise exception 'authenticated must not execute public.rls_auto_enable';
    end if;
  end if;
end;
$$;
