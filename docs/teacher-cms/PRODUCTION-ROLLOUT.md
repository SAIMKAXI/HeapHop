# Teacher CMS — production rollout record

**Database status: APPLIED AND VERIFIED (2026-12-08). Application status: NOT YET MERGED.**

The Teacher CMS schema is installed inside the existing production HeapHop Supabase project. It is not a separate Supabase project and no second active project was created.

## Production target

- Project: `heaphop`
- Project ref: `wjzixjsdgefadwbcntsr`
- Region: `ap-south-1`
- Supabase organization plan at deployment: Free

## Migration history

The production project already had these eight baseline migration records:

- `20261121174846_accounts_profiles_rls_admin`
- `20261121175610_admin_stats_last_7_days`
- `20261122085049_universities`
- `20261122085155_universities_seed`
- `20261122092409_email_and_alias_checks`
- `20261122140557_disable_without_auth_ban`
- `20261130152556_admin_delete_account`
- `20261201093815_drop_password_matches`

The two account migration filenames in the feature branch were reconciled with those existing production versions without changing their SQL contents.

The following six CMS migrations have now been applied successfully and are recorded in production:

| Version recorded by Supabase | Migration |
|---|---|
| `20261208162428` | `add_teacher_role` |
| `20261208162437` | `teacher_workspaces` |
| `20261208162447` | `teacher_lessons` |
| `20261208162456` | `teacher_classroom_sharing` |
| `20261208162506` | `teacher_material_library` |
| `20261208162515` | `teacher_cms_access_review_fixes` |

The feature branch's six CMS migration files have been renamed to use these exact version IDs. Their SQL contents are unchanged. This ensures future Supabase CLI deployments recognize these migrations as already applied rather than trying to replay them.

## Post-migration verification

Read-only checks on the production database returned:

- Application role enum values: `student`, `admin`, `teacher`.
- Five CMS tables exist: `teacher_workspaces`, `teacher_lessons`, `teacher_classrooms`, `teacher_classroom_memberships`, `teacher_materials`.
- RLS is enabled on all five tables. RLS is forced on lessons, classrooms, memberships and materials; the workspace table uses enabled RLS with its owner/admin policies.
- Public/anonymous execution is denied for `join_teacher_classroom` and `teacher_classroom_roster`.
- The private `teacher-materials` bucket exists with `public = false`, a 4 MiB file-size cap and PDF/DOCX/plain-text MIME configuration.
- Four expected triggers exist for workspace/classroom provisioning and lesson/material timestamp updates.
- Existing Auth user count remains 5; existing profile count remains 5.
- Teacher profiles, workspaces, lessons, classrooms, memberships and materials all have zero rows. This is the expected initial state.

The database schema is ready for the application code, but the CMS UI is not live until PR #6 is merged and Vercel completes its Production deployment.

## Backup limitation

The owner asked not to run local CLI commands. No local machine setup was required for the production migration, and no separate off-site logical backup was created in this operation.

Supabase documents automatic daily backups for Pro, Team and Enterprise projects; for Free projects it recommends regular logical exports using the CLI. No paid plan or extra project was created. These six changes are additive: they add a role, tables, policies, functions, triggers and a private bucket, and do not delete or rewrite existing account/profile rows.

This is not a substitute for a restorable backup. No new off-site point-in-time restore artifact is available for this rollout. For an application rollback, revert/redeploy the previous Vercel application but **leave the additive CMS schema and bucket in place**. Do not drop CMS tables or the bucket after teachers begin using them.

## Remaining application release steps

1. Ensure the latest feature-branch full application regression check is green. The local Supabase and focused DB/RLS suites must also be green after migration filename synchronization.
2. Ensure PR #6 is based on current `main`, has no behind commits, and contains the current application and migrations.
3. Mark PR #6 ready for review, then merge using a merge commit to preserve the feature/module history.
4. Verify that Vercel's Production deployment points to the merge commit.
5. Test admin invitation, teacher workspace, lessons, classroom sharing, uploads and student downloads using designated test accounts before inviting real teachers.

## Hosted staging limitation

The Supabase organization is on the Free plan and has no spare active-project slot. The connected hosted staging workflow therefore skips deployment when its isolated test-project secrets are absent. Its green skipped status is not a connected hosted integration pass. The full migration chain and RLS behavior have been validated with disposable local Supabase/PostgreSQL in GitHub Actions.

Do not add production credentials to the feature staging workflow. It remains branch-restricted and explicitly refuses the production project ref.

## Authentication email template gate — 2026-12-09

A separate OTP-based invitation/password setup fix is being prepared on branch
`fix/teacher-invite-otp-session-isolation`. It requires two hosted Auth email templates in the
existing Supabase project before the new application release is safe:

- **Invite user** → copy `supabase/templates/invite.html`
- **Reset Password** → copy `supabase/templates/recovery.html`

Use the exact dashboard steps in `docs/teacher-cms/AUTH-EMAIL-TEMPLATES.md`. Both templates must
show `{{ .Token }}` and link to `{{ .RedirectTo }}`. Do not use `{{ .ConfirmationURL }}` for
these two flows. The repository contains the templates and local Supabase config, but the
connected Supabase tools do not expose hosted Auth email-template read/write operations; this
Production setting cannot be applied or verified through the current integration.

**Do not merge/deploy the new invite-acceptance app flow to Production until both hosted templates
have been saved.** The current Production app and its existing email templates remain unchanged
during this branch work.

## Required deployment order for the OTP invitation fix

1. Save both hosted Auth email templates and add the exact redirect URLs listed in
   `AUTH-EMAIL-TEMPLATES.md`.
2. Deploy the updated `admin-create-teacher` Supabase Edge Function from this branch
   (the redirect validator accepts both the new activation page and the exact legacy callback).
   Do this before updating the Vercel app: the current production Edge Function version only
   allows the legacy callback redirect.
3. Merge the reviewed PR and verify Vercel Production is deployed from the merge commit.
4. Test one designated teacher invitation end-to-end in a separate browser profile. Confirm
   the new teacher's password works, the original administrator session remains unchanged,
   and an already-consumed OTP cannot be replayed.

The Edge Function deployment is code-only and requires no database migration. Do not send new
invitations from the new app until both hosted templates are saved.
