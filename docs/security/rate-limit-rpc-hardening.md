# Rate-limit RPC hardening

The public `rate_limit_hit` RPC must not be called with the publishable key. It is a
`SECURITY DEFINER` function that writes to the private rate-limit table. The migration
in this branch restricts execution to the Supabase `service_role`.

The website uses the `rate-limit` Edge Function instead. It accepts only POST requests
with a fresh (60-second) timestamp and an HMAC-SHA256 signature over the exact JSON
request body. The website computes the HMAC bucket key before sending the request, so raw email
addresses and IP addresses do not leave Vercel in the rate-limit payload. The Edge
Function verifies the request signature, freshness, bucket-key format, rule allowlist
and exact per-rule limits, then invokes the database RPC with the server-only Supabase
key. The publishable key is used only to reach the Edge Function gateway; it cannot
authorize a rate-limit write by itself.

## Production verification — 2026-12-12

- Vercel Production has a sensitive `RATE_LIMIT_SECRET` variable scoped only to Production. Its value is never recorded here.
- Supabase Production has the `rate-limit` Edge Function active as version 1 with JWT verification disabled; the function authenticates requests with the HMAC signature itself.
- After deployment, signed application requests reached the Edge Function and returned HTTP 200. The function returns 200 only after its timestamp/signature and policy checks pass and the service-role database RPC completes successfully. This confirmed the Vercel and Supabase secret values matched in practice.
- The database migration `20261212110242_harden_rate_limit_rpc` is applied and recorded in Production.
- Post-migration privilege verification returned: `anon = false`, `authenticated = false`, `service_role = true` for `public.rate_limit_hit(text, integer, integer)`. Execution of `public.rls_auto_enable()` is also denied to `anon` and `authenticated`.
- The updated HeapHop application is deployed on Vercel Production from merge commit `901c5d4`.

## One-time production configuration (completed)

Before deploying the new website code or applying the permission migration:

1. In the Supabase Dashboard for the HeapHop production project, open **Edge Functions → Secrets**.
2. Add a secret named `RATE_LIMIT_SECRET` with the **same existing value** used by the Vercel Production environment variable `RATE_LIMIT_SECRET`. Copy it directly between the two dashboards; do not paste it into chat, source control, or build logs.
3. Deploy `supabase/functions/rate-limit/index.ts` with JWT verification disabled. The endpoint authenticates requests itself using the HMAC signature; it does not trust CORS or the publishable key as authentication.
4. Deploy the website version that calls the Edge Function and verify sign-up, login, MFA, password reset, and teacher CMS write actions.
5. Only then apply `20261212110242_harden_rate_limit_rpc.sql`. It removes EXECUTE from PUBLIC, anon, and authenticated and leaves service_role access for the Edge Function and existing privileged Edge Functions.

The migration also revokes direct API execution of `rls_auto_enable()`. PostgreSQL's
registered DDL event trigger continues to invoke that callback when tables are created.

## Verification

After migration, this must return `false, false, true` in order:

```sql
select
  has_function_privilege('anon', 'public.rate_limit_hit(text,integer,integer)', 'EXECUTE') as anon_can_execute,
  has_function_privilege('authenticated', 'public.rate_limit_hit(text,integer,integer)', 'EXECUTE') as authenticated_can_execute,
  has_function_privilege('service_role', 'public.rate_limit_hit(text,integer,integer)', 'EXECUTE') as service_role_can_execute;
```

The same first two results should be false for `public.rls_auto_enable()`.
