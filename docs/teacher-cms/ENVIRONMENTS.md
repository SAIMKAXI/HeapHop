# Teacher CMS test environments

The teacher CMS must use a separate Supabase project and an isolated Preview configuration. Do not copy production user records, uploaded assets, or lesson data into the test project.

## Supabase test project

The connected organization `SAIMKAXI's Org` is on the Free plan. Its visible projects include two active projects (`heaphop` and `HumSukhan`) and one inactive project (`film-ki-mehfil`). Supabase's Free allowance is two active projects across Free organizations for an Owner/Administrator; paused projects do not count. The cost tool quoted **$0/month**, but that price quote does not override the active-project limit. A third hosted test project cannot currently be created within the available Free allowance.

No existing project will be paused, repurposed, upgraded, or modified for this work. The dedicated hosted test database remains pending. The production project `heaphop` (ref `wjzixjsdgefadwbcntsr`) is explicitly blocked from feature-branch Preview/staging workflows. A separate, operator-invoked production rollout is governed by `PRODUCTION-ROLLOUT.md`.

### Interim isolated Supabase environment

The no-cost test backend is a local Supabase stack started inside GitHub Actions by `.github/workflows/teacher-cms-local-supabase.yml`. Each run starts fresh containers, applies every migration from this branch, checks the teacher enum, workspace table, trigger, RLS policies and client grants, then the runner is discarded. It is separate from all hosted projects and contains no production data. The existing `teacher-cms-database.yml` also runs focused workspace RLS behavior tests against disposable PostgreSQL.

For local development, run `supabase start` and `supabase db reset --local` from this branch. Use the local API URL and keys printed by `supabase status`; do not put hosted Production keys in the local `.env.local`.

When a test-project slot is legitimately available without changing existing projects or paying for an upgrade:

1. Initialize the test database from this branch's migration files only. Start with the empty project; do not restore a production backup.
2. Add these repository Actions secrets:
   - `TEACHER_CMS_SUPABASE_ACCESS_TOKEN`: a Supabase access token for CI.
   - `TEACHER_CMS_SUPABASE_DB_PASSWORD`: the test database password.
   - `TEACHER_CMS_SUPABASE_PROJECT_ID`: the dedicated test project's project ref.
3. The workflow `.github/workflows/teacher-cms-staging.yml` runs only on `feat/teacher-cms-modules-1-8`. It skips while the secrets are absent and refuses the known production ref.

## Vercel Preview deployment

The existing GitHub/Vercel integration has already reported a successful Preview status for the earlier teacher feature branch. Keep the same Vercel project and use its automatic branch Preview for `feat/teacher-cms-modules-1-8`; this is a separate Preview deployment URL and does not replace the Production deployment.

First enable Vercel's **Automatically expose System Environment Variables** setting; the runtime guard uses `VERCEL_ENV` and `VERCEL_GIT_COMMIT_REF`. Then add **branch-scoped Preview** variables in Vercel for exactly `feat/teacher-cms-modules-1-8`:

- `SUPABASE_URL`: API URL of the test project.
- `SUPABASE_PUBLISHABLE_KEY`: publishable key of the test project.
- `SUPABASE_SECRET_KEY`: test-project secret key for the server-only teacher invitation action.
- `TEACHER_CMS_TEST_SUPABASE_PROJECT_ID`: the 20-character ref for that exact test project. The app validates it against `SUPABASE_URL` at runtime.
- `SITE_URL`: HTTPS URL of this branch's Vercel Preview deployment.
- `RATE_LIMIT_SECRET`: independent random value of at least 32 characters.

Do not set these in the Production scope or reuse production values. Branch-specific Preview variables override the shared Preview values for the selected branch. Redeploy the feature branch after changing variables. Until `TEACHER_CMS_TEST_SUPABASE_PROJECT_ID` and the matching test URL are present, the feature branch fails closed and cannot connect to any Supabase project.

In the test project's Auth redirect URL allow-list, add the Preview origin's `/auth/callback` and `/auth/confirm` paths. Do not change the production project's allow-list.

## CI and cost boundary

- `teacher-cms-database.yml` uses disposable PostgreSQL 17 for focused workspace/RLS behavior tests.
- `teacher-cms-local-supabase.yml` runs all migrations and schema/security assertions against a fresh local Supabase stack in CI.
- `teacher-cms-staging.yml` can deploy migrations only to the dedicated hosted test project and skips while its secrets are absent.
- Vercel Preview is the isolated application deployment. No additional paid Vercel environment is required.
- Never commit database passwords, access tokens, secret keys, or `.env` files.


## Production rollout boundary

The production rollout is a separate, manually approved operation. The feature-branch staging workflow must never target the production project. Do not add production credentials to the `TEACHER_CMS_*` staging secrets.

See [PRODUCTION-ROLLOUT.md](./PRODUCTION-ROLLOUT.md) for the required logical-backup, migration-history, dry-run, apply, verification, and merge order. The CMS app code must not be merged to `main` until the production schema migrations have been applied and verified. The schema changes are additive; on an application rollback, leave the new tables and bucket in place rather than deleting any teacher content.
