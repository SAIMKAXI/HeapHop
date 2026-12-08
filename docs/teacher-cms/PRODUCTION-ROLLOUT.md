# Teacher CMS — production migration and merge runbook

**Status (2026-12-08): PRE-FLIGHT ONLY. Do not merge PR #6 or apply the CMS migrations yet.**

This runbook governs the production HeapHop Supabase project only. The feature-branch staging workflow is isolated and must never receive production credentials.

## Verified production baseline

Production project: `heaphop`  
Project ref: `wjzixjsdgefadwbcntsr`  
Region: `ap-south-1`  
Status at inspection: `ACTIVE_HEALTHY`

The production migration history contains these eight existing migrations:

- `20261121174846_accounts_profiles_rls_admin`
- `20261121175610_admin_stats_last_7_days`
- `20261122085049_universities`
- `20261122085155_universities_seed`
- `20261122092409_email_and_alias_checks`
- `20261122140557_disable_without_auth_ban`
- `20261130152556_admin_delete_account`
- `20261201093815_drop_password_matches`

The two final migration filenames in this feature branch were aligned to those exact production version IDs. Their SQL contents were not changed. Production currently has the `student` and `admin` values in `public.app_role`; the teacher workspace, lesson, classroom, and material tables and the `teacher-materials` bucket are absent. The production baseline has five existing profiles/auth users and no teacher accounts.

The current production Supabase advisor baseline had no critical findings. It did return existing warnings (including the anonymous `rate_limit_hit` SECURITY DEFINER RPC grant, leaked-password protection being disabled, existing authenticated SECURITY DEFINER RPCs, and multiple permissive SELECT policies on `public.profiles`). These are pre-existing findings, not introduced by the CMS migration. Re-run the advisors after migration and compare for new CMS-specific findings; do not silently treat the baseline as zero warnings.

## Gate 1 — create and preserve a restorable backup

The organization is on Supabase Free. Do not assume a managed daily backup exists. Supabase recommends regular logical exports for Free projects; the official CLI guide documents separate role, schema, and data dumps:

- [Supabase backup and restore using the CLI](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore)
- [Supabase database backups](https://supabase.com/docs/guides/platform/backups)

From a trusted local workstation (not a public GitHub Actions artifact), install the Supabase CLI and Docker. In the Supabase Dashboard, open the production project's **Connect** panel and copy its Session Pooler connection string. Supply the database password locally; do not paste it into chat, commit it, add it to feature-staging secrets, or place it in a public workflow.

In PowerShell, use a private directory outside the repository. Keep the connection string in the current shell only:

```powershell
$BackupDir = Join-Path $HOME ("heaphop-prod-backup-" + (Get-Date -Format "yyyyMMdd-HHmmss"))
New-Item -ItemType Directory -Force -Path $BackupDir | Out-Null
$secureUrl = Read-Host "Paste the production Session Pooler connection string" -AsSecureString
$urlPtr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secureUrl)
try {
  $env:HEAPHOP_DB_URL = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($urlPtr)
} finally {
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($urlPtr)
}
```

Then generate the three logical backup files:

```powershell
supabase db dump --db-url $env:HEAPHOP_DB_URL -f (Join-Path $BackupDir "roles.sql") --role-only
supabase db dump --db-url $env:HEAPHOP_DB_URL -f (Join-Path $BackupDir "schema.sql")
supabase db dump --db-url $env:HEAPHOP_DB_URL -f (Join-Path $BackupDir "data.sql") --use-copy --data-only -x "storage.buckets_vectors" -x "storage.vector_indexes"
```

Confirm all three files are non-empty, record their SHA-256 hashes, and store a second encrypted copy in a private location outside the repository. Do not upload a dump to this public repository or a public CI artifact. Keep the backup until the production app and teacher flows have been accepted. A backup is not considered verified merely because the dump commands returned exit code 0; check that the files exist and, preferably, perform a restore drill into a disposable local Postgres/Supabase instance using the official restore procedure before proceeding.

**Stop here** if the backup cannot be completed, if any file is missing/empty, or if a restore check fails.

## Gate 2 — prove migration history and dry-run target

From the feature branch, after checking that the worktree is clean:

```powershell
supabase link --project-ref wjzixjsdgefadwbcntsr
supabase migration list --remote
supabase db push --remote --dry-run
```

The migration list must show the eight existing production migrations above as applied. The dry-run must propose exactly these six CMS migrations, in order, and no old account migration or unrelated file:

1. `20261207194500_add_teacher_role`
2. `20261207194600_teacher_workspaces`
3. `20261207202000_teacher_lessons`
4. `20261207210000_teacher_classroom_sharing`
5. `20261208200000_teacher_material_library`
6. `20261208210000_teacher_cms_access_review_fixes`

The CLI must identify the production project ref `wjzixjsdgefadwbcntsr` as its target. If any migration history row is missing, extra, duplicated, or out of order, or if the dry-run proposes anything other than those six CMS files, stop. Do not run `migration repair` or edit the remote migration-history table as a shortcut; inspect the real schema/function effects first.

## Gate 3 — apply database migrations before deploying CMS app code

Only after Gates 1 and 2 pass, apply from an interactive local terminal:

```powershell
supabase db push --remote
```

Read the target project printed by the CLI and inspect the migration list before accepting its confirmation prompt. Do not use `--yes` in this manual production step. If the CLI proposes any migration outside the six listed above, cancel.

After success, run:

```powershell
supabase migration list --remote
```

Then verify through the Supabase Dashboard or read-only SQL that:

- `public.app_role` includes `teacher`;
- `public.teacher_workspaces`, `public.teacher_lessons`, `public.teacher_classrooms`, `public.teacher_classroom_memberships`, and `public.teacher_materials` exist;
- all CMS tables have RLS enabled and expected policies/grants exist;
- `storage.buckets` contains `teacher-materials` with `public = false` and a 4 MiB file-size limit;
- the six CMS migrations are recorded as applied;
- no production user/profile data was deleted or rewritten.

Re-run the Supabase security/performance/health issues check. Compare results with the pre-migration warning baseline above and investigate any new critical or CMS-related warning before moving on.

If any migration fails partway through, stop. Inspect the remote migration list and actual schema to identify which files committed successfully. Do not blindly rerun a partially applied SQL file and do not use `db reset` against production.

## Gate 4 — merge PR #6 and deploy the application

Only after the database migration and post-migration verification pass:

1. Confirm PR #6 is still based on current `main`, all required GitHub Actions checks are green, and its diff contains the intended CMS feature plus the migration timestamp alignment.
2. Accept or explicitly defer the Learn-home teacher-attribution UX note and hosted user-journey limitation documented in the PR.
3. Convert PR #6 from draft to ready for review.
4. Merge with a **merge commit** to preserve the feature-branch/module history. Do not force-push or delete the feature branch before the merge is verified.
5. Let the existing Vercel Git integration deploy `main` to Production. Confirm the deployment points to the expected merge commit before live testing.

Do not add production credentials to `teacher-cms-staging.yml`. That workflow is feature-branch-only and intentionally rejects the production project.

## Gate 5 — live acceptance

After the production deployment succeeds, test with a designated test teacher account and a test student account:

- admin creates/invites a teacher;
- invited teacher completes activation and reaches only their own CMS;
- teacher creates and previews a lesson;
- teacher uploads one PDF and one allowed source/text file;
- material remains private until explicitly shared;
- student joins that teacher's classroom and sees only explicitly shared material;
- student can read/download allowed shared files;
- a different teacher and a non-enrolled student cannot access those lessons/files;
- unshare and membership removal revoke access;
- a disabled/demoted teacher loses classroom and material access.

Do not use real course content or confidential files in the acceptance test. Clean up only test accounts and test files after confirming the intended retention behavior.

## Rollback boundary

- If the new Vercel deployment has an application problem, redeploy the previous known-good Production deployment or use a reviewed revert commit. Keep the additive CMS schema in place while deciding the code fix.
- Do not drop CMS tables, enum values, policies, functions, or the private bucket as a reflexive rollback; that could destroy teacher content created after rollout.
- If the database migration itself fails, stop and inspect the actual state before deciding whether to repair forward. Use the verified backup only through a deliberate restore plan; restore operations can cause downtime and data loss after the backup point.
