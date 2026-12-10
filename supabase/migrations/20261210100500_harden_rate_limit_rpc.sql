-- The public website must not be able to call this privileged RPC directly.
-- The rate-limit Edge Function verifies a server HMAC and calls it with service_role.
revoke all on function public.rate_limit_hit(text, integer, integer)
  from public, anon, authenticated;
grant execute on function public.rate_limit_hit(text, integer, integer)
  to service_role;

-- This is an event-trigger callback, not an application RPC. PostgreSQL invokes it
-- from the registered DDL event trigger; API roles must not be able to call it directly.
revoke all on function public.rls_auto_enable()
  from public, anon, authenticated;
