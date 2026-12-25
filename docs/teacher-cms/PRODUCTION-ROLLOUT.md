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


## Teacher account provisioning redesign — 2026-12-09

The previous OTP invitation and custom email-template proposal has been superseded on the existing feature branch and PR #8. The replacement uses an administrator-entered initial password and no teacher invitation email.

### Branch implementation

- The Admin panel lists **Teachers Accounts** separately above **Users Accounts**. Both sections provide role-scoped Enable/Disable and email-confirmed Delete actions. Teacher deletion cascades through that teacher's private CMS workspace and content.
- The administrator enters and confirms an initial password for each teacher. Choose a different strong password for every teacher and share it using a separate secure channel. HeapHop does not send, store or log the password.
- Teacher deletion first disables the account, removes all files in the teacher's private Storage prefix using the Supabase Storage API, and then deletes the Auth user. A cleanup failure leaves the account disabled for a safe retry.
- Supabase Auth Admin creates the account with email confirmation enabled and a trusted `app_metadata.must_change_password` marker. The administrator must first verify the email against an official staff record because setting `email_confirm: true` does not prove inbox ownership.
- A teacher who signs in with the initial password can only reach the mandatory password-change page. The server-side function updates the password and removes the trusted marker in one privileged operation, then signs out the old session. A fresh login is required.
- Proxy authorization, server actions and teacher-owned database/Storage RLS policies enforce the first-login gate. Direct SECURITY DEFINER classroom invite-code, rotation and roster RPCs check the same marker. The marker is never stored in user-editable metadata.
- The local-Supabase workflow now runs a dedicated Module 10 test for the first-login marker and Deno type-checks the Edge Functions.
- Normal forgotten-password recovery is restored to Supabase's standard reset-link flow and default Auth templates; the OTP templates, manual invite page and template override configuration are removed.

### Deployment and audit boundary

- Existing PR: **#8** on `fix/teacher-invite-otp-session-isolation`. Continue modifying this branch; do not create a duplicate PR.
- The first-login SQL migration is now applied to Production under the owner's instruction. No merge to `main` or Vercel Production deployment has occurred.
- The new `admin-create-teacher-v2`, `teacher-password-change`, and `admin-delete-teacher` functions are deployed and active in Production as v1. The legacy `admin-create-teacher` v3 endpoint remains untouched for the currently live app, which still uses the invitation payload. Its exact deployed source and `verify_jwt = false` configuration are retained in the feature branch. The new application calls v2, so both contracts coexist through the Vercel cutover.
- The first-login migration `20261209052850_teacher_initial_password_gate.sql` has been applied to Production. Supabase recorded version `20261209052850`; the repository file uses the same version so future CLI migration checks remain aligned.
- Hosted Supabase staging is unavailable under the current Free-plan project limit. The preview must continue to fail closed against the production Supabase project; local disposable Supabase and SQL/RLS tests are required.
- The earlier Supabase development-branch inventory was empty, so there was no Supabase branch to remove. The previous Vercel Preview deployment is a completed deployment and the connected integration does not expose a delete action; it remains separate from Production. Do not treat this old Preview as a release or a validation of the newly committed changes.

### Required gates before merge or deployment

1. Green current-commit GitHub workflows, including website typecheck/build/browser tests, extension checks, local Supabase migrations and database/RLS assertions.
2. Review the full PR diff and confirm no secrets, passwords, or user-editable trusted flags are introduced.
3. Verify teacher account creation, first-login blocking, successful password rotation and re-login, teacher-specific enable/disable/delete, and that existing admin/student accounts remain unaffected.
4. Confirm the Preview cannot connect to Production Supabase. Hosted test-project deployment remains skipped unless a dedicated test project becomes available.
5. The first-login migration has been applied and verified. Obtain explicit approval before merging PR #8 or deploying the Supabase Edge Functions and Vercel Production app.


## 2026-12-09 — final pre-release hardening

- Production migration `20261209052850_teacher_initial_password_gate` remains applied.
- Production migration `20261209112009_teacher_classroom_invite_rotation_search_path` fixes invite-code rotation's empty-search-path pgcrypto lookup. Verified under the active teacher's JWT in a rollback-only transaction; no live classroom code was changed.
- Vercel Production credentials `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, and `RATE_LIMIT_SECRET` are now targeted to Production only. Preview/Development will fail closed instead of connecting to Production Supabase.
- The app PR still requires final source CI after the latest HMAC-based Edge Function rate limiting and global first-login session revocation changes. Do not mark the release complete until these checks pass.
- Global sign-out revokes refresh sessions, not already-issued access JWTs. The original initial-password marker remains in those JWT claims and the CMS RLS gate denies access until the access tokens expire.

## 2026-12-10 — classroom governance release checklist

**Status: APPLIED AND VERIFIED (2026-12-12).** PR #13 was merged as `901c5d4`, and the corresponding Vercel Production deployment is READY.

Production preflight confirmed one active admin and one active teacher, each with one verified TOTP factor and no active staff account missing verified MFA. The `rate-limit`, `admin-create-teacher-v2`, `admin-create-teacher`, `admin-delete-teacher`, and `teacher-password-change` Edge Functions are active. The `rate-limit` function is version 1 with JWT verification disabled; HMAC authentication is enforced within the function.

The migrations are applied and recorded under the exact versions below (the Supabase migration API generated these version IDs, and the repository filenames have been synchronized to match):

1. `20261212110242_harden_rate_limit_rpc` — direct `anon` and `authenticated` execution of `public.rate_limit_hit()` revoked; `service_role` retains execute access. Direct API execution of `public.rls_auto_enable()` is also revoked.
2. `20261212110259_classroom_governance` — admin and teacher database gates now require an AAL2 JWT; classroom join requests, multi-classroom support, classroom-specific sharing, archiving and audit logging are installed.

Post-migration verification confirmed that `private.is_admin()`, `private.teacher_password_ready()` and `private.session_is_aal2()` check the JWT `aal` claim for `aal2`. The direct rate-limit RPC privilege check returned `false, false, true` for `anon`, `authenticated` and `service_role`. The two public rate-limit/RLS callback security advisories are no longer present.

Existing content remained present after the migration: 1 classroom, 1 classroom membership, 1 teacher material and 0 lessons. The new classroom share tables exist (1 classroom-material share); join requests are initially empty. No teacher content rows were deleted.

Separate Supabase advisory items remain: leaked-password protection is disabled, and a set of authenticated SECURITY DEFINER application RPCs are reported by the linter. These are outside the two migrations and remain follow-up review items; their intended application-side role/session checks should continue to be reviewed.

Rollback: redeploy the previous app and Edge Functions. Leave the schema in place (it is additive); to relax the `aal2` requirement temporarily, re-create `private.teacher_password_ready()` and `private.is_admin()` from `20261209052850` and `20261121174846`.

## 2026-12-14 — security clean-up and two-factor recovery

**Status: APPLIED 2026-12-25.** The file was renamed to the version Supabase recorded; its SQL is unchanged.

Migration `20261225162211_security_cleanup`:

1. Drops the single-classroom RPCs `teacher_classroom_invite_code()`, `rotate_teacher_classroom_invite_code()` and `teacher_classroom_roster()`, and the unused helpers `private.student_in_teacher_classroom()` and `private.student_can_read_teacher_materials()`. The app no longer calls any of them.
2. **Deletes every `.txt` teacher material** (rows, their classroom shares, and their stored objects) and refuses `.txt` from now on. If Storage refuses the SQL delete, the migration logs a notice and continues: then open **Storage → teacher-materials**, search for `.txt`, and delete what is left by hand.
3. Adds two-factor recovery: hashed one-time recovery codes for the admin (`replace_mfa_recovery_codes`, `mfa_recovery_codes_left`, `use_mfa_recovery_code`, at most five wrong codes an hour) and `admin_reset_teacher_mfa` for teachers. Both remove the account's authenticator (`auth.mfa_factors`); a teacher reset also ends all of that teacher's sessions. Every use is written to the audit log.
4. Clears the "authenticated users can execute SECURITY DEFINER functions" linter warnings: the 23 application RPCs move to `private.rpc_<name>` and `public.<name>` becomes a `SECURITY INVOKER` wrapper with the same arguments and result. Callers are unchanged.

After applying:

- Sign in as the admin, open **Your account → Recovery codes**, choose **Create recovery codes**, and store the ten codes away from the phone.
- Leaked-password protection: the Supabase switch needs the Pro plan, so the app checks new passwords itself against the free Have I Been Pwned range API (`src/server/pwned.ts`). No secret or setting is needed; set `PWNED_PASSWORDS_URL=off` only to turn it off. The linter will keep showing "Leaked password protection disabled" on the Free plan; that item is covered by the app.
- Expected remaining linter items: none of the SECURITY DEFINER warnings; the leaked-password item above.

### Last resort: the admin has lost both the authenticator and the recovery codes

Only the owner of the Supabase project can do this. In the Supabase dashboard, open **SQL Editor** and run, with the admin's email:

```sql
delete from auth.mfa_factors
where user_id = (select id from auth.users where email = 'ADMIN-EMAIL-HERE');
```

The admin then signs in with their password and is asked to set up a new authenticator at once. Create new recovery codes straight after.

## 2026-12-14 — classroom and file rules

**Status: APPLIED 2026-12-25.** The file was renamed to the version Supabase recorded; its SQL is unchanged.

Migration `20261225162230_classroom_rules`:

1. At most 5 classrooms per teacher **in total**: archived ones count, and deleting one frees its place. Existing teachers who already have more keep them, but can't create another until they're below 5.
2. At most 70 students per classroom, and a student can be in at most 3 classrooms that aren't archived. Both are checked when a student asks to join and again when the teacher approves.
3. At most 10 join requests per student per classroom, and a 10-hour wait after a rejection (`private.classroom_join_attempts`). Requests already pending count as the first.
4. New RPC `delete_teacher_classroom(classroom, name)`: the teacher retypes the name. Memberships, requests and shares go; lessons and files stay. It's audited as `classroom.deleted`.
5. Files: at most 10 MiB each (table check and bucket `file_size_limit`), and at most 200 MiB per teacher (insert trigger, error `HH020`).

Also deploy:

- **Edge Function `admin-delete-teacher`** (redeploy). When no other active teacher exists, the admin can now delete a teacher **with everything** (`deleteEverything: true`, no receiver). The function refuses this with `receiver_required` while another active teacher exists.
- **Uploads now go straight from the browser to Storage** through one-time links (`createSignedUploadUrl`), because Vercel refuses request bodies over 4.5 MB. The site's CSP allows `connect-src` to exactly `<SUPABASE_URL>/storage/v1/object/upload/sign/teacher-materials/`. Nothing needs configuring, but check one upload of a 5–10 MB PDF on Production after deploying.

## 2026-12-14 — PRs #22–#26

No database changes. Vercel deploys them with `main`. After deploying, check on Production:

1. Upload a 5–10 MB PDF as a teacher; open it (it shows in the page's frame) and download it.
2. Open a shared `.cpp` file: it opens in the editor.
3. Delete a file: the page says "Material deleted." If a delete is refused, the message now says why, and Vercel's logs show `[teacher] material-delete…` with the error code.

## 2026-12-25 — editing file details

**Status: APPLIED 2026-12-25.** The file was renamed to the version Supabase recorded; its SQL is unchanged. Migration `20261225165949_edit_material_details` grants signed-in users an update of `title`, `description` and `topic_slug` on `teacher_materials`; the existing row policy limits it to the active teacher who owns the file. It only adds, so the website works with it before and after PR #33.

Checked after applying: signed-in users can update those three columns and no others, anonymous users can update none, and the number of files was unchanged.

## 2026-12-25 — leaving a classroom and rejected requests

**Status: APPLIED 2026-12-25.** The file was renamed to the version Supabase recorded; its SQL is unchanged. It only adds, so the website works with it before and after PR #32.

Migration `20261225162236_student_leave_and_rejections`:

1. Policy `students leave own classrooms`: a student may delete their own membership. It is audited as `classroom.member_left`.
2. New RPC `student_rejected_join_requests()`: the student's requests turned down in the last 14 days. A trigger clears a rejection once the student is enrolled.

Checked after applying: row counts of profiles, classrooms, memberships, lessons and files were unchanged, and no owner-privileged function in `public` can be called by signed-in or anonymous users.
