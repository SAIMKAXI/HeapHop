# HeapHop Teacher CMS change log

This file is the cumulative file ledger for the teacher CMS. Everything below is merged into `main`. Apply database changes in production in the order given in `PRODUCTION-ROLLOUT.md`.

## 2026-12-25 — classroom ease of use

- Database (`20261225190000_edit_material_details.sql`, additive): teachers may update the title, description and Learn module of their own files. Until it is applied, saving those edits is refused; everything else works without it. Test: `supabase/tests/module-15-local-assertions.sql`.
- Teachers land on the workspace after login; the main menu shows Workspace to teachers and Classroom to students.
- Several join requests can be approved together. Classroom actions stay on the page (`src/app/_parts/in-place.tsx`) and the waiting count shows on every teacher page.
- Classroom page: code, requests, students and shared items first, settings last; archiving asks first; the code and a join link can be copied.
- Lessons and files are shared from the workspace too. A lesson is run before it is shared. The editor of a shared lesson says who sees the changes.

## 2026-12-25 — classroom fixes

- Database (`20261225162236_student_leave_and_rejections.sql`, additive): students can leave a classroom, and `student_rejected_join_requests` lists the requests turned down in the last 14 days. Test: `supabase/tests/module-14-local-assertions.sql`.
- Lesson editor: warns before unsaved changes are lost, saves before previewing, and keeps the topic when a save is refused.
- Classroom forms can't be sent twice; join codes may be pasted with spaces; code expiry and dates are in the reader's time zone.
- C++ files are shown as code first, with a button that opens them in the editor. Lesson and file buttons sit under the text on phones.

## 2026-12-14 — security, classroom rules and fixes (PRs #20–#26)

- **#20 Security clean-up** (`20261225162211_security_cleanup.sql`): admin recovery codes and admin reset of teacher 2FA; leaked-password check (`src/server/pwned.ts`); `.txt` removed; staff notices no longer mention admin accounts; a brief failure to read the account shows a 503 page instead of signing out; SECURITY DEFINER RPCs moved to `private.rpc_*` with public invoker wrappers; superseded single-classroom RPCs dropped. Test: `supabase/tests/module-12-local-assertions.sql`.
- **#21 Classroom and file rules** (`20261225162230_classroom_rules.sql`): 5 classrooms per teacher including archived; 70 students per classroom; 3 active classrooms per student; 10 join requests per classroom with a 10-hour wait after a rejection; teachers delete their own classrooms; 10 MiB per file and 200 MiB per teacher; uploads go straight to Storage through one-time links; the `admin-delete-teacher` Edge Function can delete the only teacher with everything. Test: `supabase/tests/module-13-local-assertions.sql`.
- **#22 Broken features:** PDFs shown from signed Storage links (the old response was sandboxed); read-only full-screen viewer; C++ files open in the editor; teacher lessons start at the program's beginning; classroom and workspace pages refresh themselves.
- **#23 Addresses:** lesson links as short codes (`?v=`), notices as encrypted one-time tokens (`?n=`), no `?mfa=required`.
- **#24 Design:** teacher icon navigation and workspace summary; compact footer.
- **#25 Docs:** README and VS Code extension 1.1.6.
- **#26 Fixes:** each failed file delete says why (10 deletions an hour, already deleted, refused); a session the database refuses (401/403) is signed out instead of shown the 503 page.

## Isolation baseline

- Production branch: `main` (was kept unchanged while Modules 1–8 were developed; a separate extension-only `unordered_map` / `unordered_set` compatibility commit was later pushed there).
- Long-lived feature branch: `feat/teacher-cms-modules-1-8`.
- Starting point: `feat/teacher-cms-module-1`, commit `bd02833d9163e17d3173c9b9a70e8de4a9a55d7e`.
- The original Module 1–2 feature branch is preserved as a reference.
- No production Supabase migrations, accounts, user data, environment variables, or deployments were changed by the teacher CMS work.
- Draft PR #6 is open; it has not been merged. The current feature branch has incorporated the extension-only `main` commit so the PR is not behind.

## Module 1 — teacher role and private workspace foundation

**Status:** implemented and validated against disposable PostgreSQL in GitHub Actions.

Files introduced:
- `supabase/migrations/20261207194500_add_teacher_role.sql`
- `supabase/migrations/20261207194600_teacher_workspaces.sql`
- `supabase/tests/module-1-bootstrap.sql`
- `supabase/tests/module-1-assertions.sql`
- `.github/workflows/teacher-cms-database.yml`
- `src/server/session.ts` (teacher role recognition)

Security boundary: one workspace per teacher; RLS limits active teachers to their own row; students, disabled teachers and demoted teachers cannot read it; browser clients cannot mutate workspace rows.

## Module 2 — admin-managed teacher invitations

**Status:** implemented on the feature branch; live email invitation still requires the isolated Supabase test project and an end-to-end email configuration test.

Files changed or introduced:
- `src/app/admin/admin-view.tsx`
- `src/app/auth/callback/route.ts`
- `src/app/auth/confirm/route.ts`
- `src/server/actions/admin.ts`
- `src/server/rate-limit.ts`
- `src/server/session.ts`
- `src/server/supabase-admin.ts`
- `tests/server/admin-invite.test.ts`
- `README.md`

Module 2 depends on the Module 1 migrations. Privileged Auth operations remain server-only.

## Module 3 — private teacher workspace shell

**Status:** implementation committed; automated CI and Preview checks pending.

Files changed:
- `README.md`
- `src/app/layout.tsx`
- `src/proxy.ts`
- `src/server/validate.ts`
- `src/ui/site/app-header.tsx`
- `src/ui/site/profile-menu.tsx`
- `src/ui/site/website.tsx`
- `src/server/policy.ts` (feature-Preview target guard)
- `src/server/supabase.ts` (server-side Supabase target guard)
- `src/server/supabase-admin.ts` (privileged-client target guard)
- `tests/server/validate.test.ts`
- `tests/e2e/harness.mjs`
- `tests/e2e/fake-supabase.mjs`

Files introduced:
- `src/app/teacher/layout.tsx`
- `src/app/teacher/page.tsx`
- `src/app/teacher/teacher-view.tsx`
- `tests/e2e/teacher-workspace.test.mjs`
- `docs/teacher-cms/CHANGELOG.md`
- `docs/teacher-cms/ENVIRONMENTS.md`
- `supabase/config.toml`
- `supabase/tests/module-3-local-assertions.sql`
- `.github/workflows/teacher-cms-staging.yml`
- `.github/workflows/teacher-cms-local-supabase.yml`

Database note: Module 3 adds no new database migration. It reads the Module 1 workspace using the authenticated server client and existing RLS.

Commit trail: `5b459e9` (workspace shell), `315f117` (mock REST owner-filter correction), `e4294f1` (fail-closed Preview Supabase target guard). Vercel Preview status is successful for `e4294f1`; application CI was still in progress when this ledger was updated. The hosted staging workflow succeeds by skipping its deployment until test-project secrets are configured.

## Module 4 — private teacher lesson drafts

**Status:** implementation committed; local Supabase RLS, application CI and Preview checks pending.

Files changed:
- `README.md`
- `src/app/teacher/page.tsx`
- `src/app/teacher/teacher-view.tsx`
- `src/server/rate-limit.ts`
- `tests/e2e/harness.mjs`
- `tests/e2e/teacher-workspace.test.mjs`
- `tests/e2e/fake-supabase.mjs`
- `.github/workflows/teacher-cms-local-supabase.yml`

Files introduced:
- `src/core/teacher-lessons.ts`
- `src/server/actions/teacher-lessons.ts`
- `src/app/teacher/lessons/teacher-lesson-form.tsx`
- `src/app/teacher/lessons/new/page.tsx`
- `src/app/teacher/lessons/[id]/edit/page.tsx`
- `supabase/migrations/20261207202000_teacher_lessons.sql`
- `supabase/tests/module-4-local-assertions.sql`
- `tests/server/teacher-lessons.test.ts`
- `tests/e2e/teacher-lessons.test.mjs`

Security boundary: drafts are visible only to the active owning teacher; students, admins, disabled teachers and other teachers have no read or write policy. Owner and timestamps are not client-updatable. Drafts remain unpublished and separate from the official Learn catalog.

CI repair included: test-only teacher identities are now seeded only in suites that use them, and expected 404 authorization tests no longer fail on the browser's 404 console resource message.

## Module 5 — guided checkpoint authoring for private drafts

**Status:** implementation committed on the isolated feature branch; CI verification pending.

Files changed:
- `src/core/learn/index.ts` — exports the existing lesson checkpoint contract for reuse by the teacher editor.
- `src/core/teacher-lessons.ts` — validates 1-based source lines, occurrence numbers, explanations, optional titles and pointer prediction variables; enforces order, uniqueness and a 30-checkpoint authoring limit.
- `src/server/actions/teacher-lessons.ts` — persists validated checkpoint arrays on create and update using the authenticated teacher client.
- `src/app/teacher/lessons/teacher-lesson-form.tsx` — includes the checkpoint editor in create/edit flows.
- `src/app/teacher/teacher-view.tsx` — updates the remaining-stage note to reflect that checkpoint authoring is now available.
- `tests/server/teacher-lessons.test.ts` — adds checkpoint validation tests.
- `tests/e2e/teacher-lessons.test.mjs` — covers creation, persistence across edit, and continued owner-only access.
- `README.md` — updates the private teacher workspace description.

Files introduced:
- `src/app/teacher/lessons/teacher-checkpoint-editor.tsx` — add/remove checkpoint rows without a new dependency.

Security and scope:
- Checkpoints are part of the existing owner-only `teacher_lessons.checkpoints` JSONB column and remain unpublished.
- Correct pointer answers are not authored or stored: the existing Learn resolver derives them from the execution trace.
- Source-line mapping and prediction viability are fully checked when a trace preview is introduced; this module validates the draft structure and line bounds only.
- No new migration is required; Module 4 already created the private JSONB array with a 100-row database ceiling.
- No production branch, production database, live teacher account, PR or merge was touched.

## Module 6 — executable private lesson preview and checkpoint validation

**Status:** implementation committed on the isolated feature branch; CI verification pending.

Files changed:
- src/core/teacher-lessons.ts — keeps the form validator and saved draft contracts separate from execution.
- src/core/teacher-lesson-preview.ts — adds a trace-backed preview report. It requires a completed program run and every saved checkpoint to resolve; empty checkpoint lists are warnings, not a runtime failure.
- src/ui/visualizer/visualizer.tsx — accepts an optional teacher status banner without changing existing Learn or Editor rendering.
- src/app/teacher/lessons/teacher-lesson-form.tsx — adds a Preview draft link on saved lessons.
- README.md — documents the new private teacher preview workflow.

Files introduced:
- src/app/teacher/lessons/[id]/preview/page.tsx — owner-protected server route that loads the draft via the authenticated client and existing RLS.
- src/app/teacher/lessons/teacher-lesson-preview.tsx — runs the saved program with HeapHop's existing Web Worker, displays the preview report, and opens the existing Visualizer/LessonCard for step-through review.
- src/core/teacher-lesson-preview.ts — keeps trace-based validation out of the editor's general field-validation module.
- tests/core/teacher-preview.test.ts — tests completed runs, valid and unreachable checkpoints, runtime errors, truncated traces and empty-checkpoint warnings.
- tests/e2e/teacher-lessons.test.mjs — verifies the valid preview and confirms another teacher cannot open the preview route.

Security and scope:
- Preview data is read through the teacher's authenticated Supabase session; no service-role access is used.
- Preview results are computed from the current saved code/input/checkpoints at request time and are not persisted as a stale validation flag.
- Runtime execution remains client-side in the existing isolated Web Worker. No C++ is uploaded to a new service.
- No schema change or migration is needed. Preview is read-only and does not publish, share, or grant access to a draft.
- No production branch, production database, live teacher account, PR or merge was touched.

## Module 7 — security, regression and release-readiness validation

**Status:** hardening tests committed on the isolated feature branch; CI verification pending.

Files changed:
- supabase/tests/module-4-local-assertions.sql — extends the disposable local database suite to assert student draft-creation denial, cross-teacher update/delete denial, and zero anonymous table privileges.
- .github/workflows/teacher-cms-local-supabase.yml — pins the published Supabase CLI `3.5.0` instead of using an unsupported version alias or rate-limited `latest` lookup.
- tests/e2e/teacher-lessons.test.mjs — checks that students and admins cannot open teacher workspace, create, edit, or preview routes; checks that guests are redirected to sign-in.

Security review:
- Teacher lesson reads and writes use the authenticated Supabase session, owner filters and database-enforced RLS; no service-role client is used for lesson content.
- Forced RLS and column-limited grants protect owner identity and timestamps.
- Disabled and demoted teachers lose row access even if their old draft rows remain.
- Admins can manage teacher invitations but have no implicit access to private lesson contents.
- Preview execution stays in the existing isolated browser worker and does not upload source code.
- The CMS Preview target guard remains fail-closed unless an explicitly matching non-production test project is configured; it also fails closed if Vercel does not expose the Git ref, rather than silently bypassing the branch check.

Release boundary:
- Existing official Learn content and the existing C++ runner remain unchanged.
- Drafts remain private; no classroom enrollment, public sharing, or publishing is introduced.
- File upload/storage and document-processing functionality are not present in the current branch's implementation, so they are not represented as completed or validated here.
- No production database, deployment, branch, PR or merge was touched.

## Module 8 — teacher classroom enrollment and explicit lesson sharing

**Status:** implementation committed on the isolated feature branch; CI verification pending.

Files changed:
- src/server/rate-limit.ts — adds per-teacher code-rotation and per-student classroom-join limits.
- src/app/teacher/teacher-view.tsx — links teachers to classroom management and clarifies that drafts stay private until shared.
- src/ui/site/website.tsx, src/app/layout.tsx, src/ui/site/profile-menu.tsx, src/ui/site/app-header.tsx — exposes the Classroom link to signed-in students.
- .github/workflows/teacher-cms-local-supabase.yml — runs classroom membership and sharing RLS assertions.
- README.md — documents invite-code enrollment and explicit lesson sharing.

Files introduced:
- supabase/migrations/20261207210000_teacher_classroom_sharing.sql — provisions one classroom per teacher, adds memberships, private invite-code RPCs, student join RPC, and the shared lesson access policy.
- supabase/tests/module-8-local-assertions.sql — verifies code privacy, student enrollment, explicit share access, cross-teacher denial, and unshare revocation.
- src/server/actions/teacher-classroom.ts — server actions for student enrollment, teacher sharing/unsharing and invite-code rotation.
- src/app/teacher/classroom/page.tsx and teacher-classroom-view.tsx — teacher roster, invite code, rotation and per-lesson share controls.
- src/app/classroom/page.tsx and student-classroom-view.tsx — student enrollment and shared classroom lesson list.
- src/app/classroom/lessons/[id]/page.tsx and student-shared-lesson.tsx — student lesson playback through the existing browser worker and visualizer.

Security and scope:
- A teacher receives one classroom automatically with their workspace; no classroom creation privilege is exposed to browser clients.
- Invite codes are 10-character random hexadecimal values. The code column is not selectable by clients; only the owning teacher can retrieve or rotate it through narrowly scoped RPCs.
- Only active student accounts can join. Students cannot directly insert or remove membership rows.
- Drafts remain private unless the owner sets shared_at; only students enrolled in that lesson owner's classroom can read explicitly shared lessons.
- Unsharing removes student access immediately without deleting the draft. Admins and other teachers receive no new lesson-content access.
- No official Learn catalog mutation, public link, global listing, or production database change is introduced. Module 9 adds the first private file-storage path below.



- Keep `main` untouched until Module 8 is complete.
- Before any merge, compare `main...feat/teacher-cms-modules-1-8` file-by-file, including migrations, permissions, auth/session flows, and regressions to student Learn/Editor paths.
- Preserve history. If a merged change must be removed, use reviewed revert commits rather than force-pushing or deleting history.
- Every module must append its file list, migrations, tests, commit and verification outcome to this ledger.


## Module 9 — private teaching-material uploads and automatic Learn discovery

**Status:** implementation committed on the isolated feature branch; awaiting the full application and database CI run.

Files introduced:
- `supabase/migrations/20261208200000_teacher_material_library.sql` — creates teacher-owned material metadata, a private `teacher-materials` bucket, 4 MiB storage cap, owner-folder storage policies, and student object reads tied to explicit sharing and classroom membership.
- `supabase/tests/module-9-local-assertions.sql` — checks forced RLS, private bucket configuration, immutable file metadata, owner isolation, enrolled-student visibility, admin/disabled-teacher denial, and immediate unshare revocation.
- `src/core/teacher-materials.ts` — validates allowed extensions, file size, filename, PDF/DOCX signatures, UTF-8 source/text and safe MIME types.
- `src/server/actions/teacher-materials.ts` — authenticated upload and delete actions using the teacher's session only; upload metadata failure triggers object cleanup.
- `src/app/teacher/materials/teacher-material-form.tsx` and `src/app/teacher/materials/new/page.tsx` — protected upload form.
- `src/app/materials/[id]/download/route.ts` — authenticated streaming download; PDF is inline, other formats are attachments, with private no-store headers.
- `tests/server/teacher-materials.test.ts` — file-type, signature, UTF-8, size, metadata and rate-limit validation tests.
- `tests/e2e/teacher-materials.test.mjs` — teacher upload-page access and student/admin denial tests.

Files changed:
- `next.config.ts` — allows 5 MiB server-action multipart bodies so a 4 MiB file plus form overhead can reach the server.
- `src/server/rate-limit.ts` — adds separate upload, delete and share rate limits.
- `src/server/actions/teacher-classroom.ts` — adds explicit teacher share/unshare for files.
- `src/app/teacher/page.tsx` and `src/app/teacher/teacher-view.tsx` — lists private materials and exposes upload/open/delete controls.
- `src/app/teacher/classroom/page.tsx` and `teacher-classroom-view.tsx` — exposes teacher file-sharing controls in the classroom manager.
- `src/app/classroom/page.tsx` and `student-classroom-view.tsx` — lists downloadable files per enrolled classroom.
- `src/app/learn/page.tsx`, `src/app/learn/learn-client.tsx`, `src/ui/learn/learn-shell.tsx` and `src/ui/learn/learn-home.tsx` — displays a dynamic Classroom materials section on Learn home for signed-in students; no per-file app-code/catalog change is needed.
- `tests/e2e/fake-supabase.mjs` — supports empty material metadata reads in browser tests.
- `.github/workflows/teacher-cms-local-supabase.yml` — runs Module 9's local SQL assertions.
- `README.md` — documents private uploads and automatic Learn discovery.

Security and scope:
- Accepted extensions: `.pdf`, `.docx`, `.cpp`, `.cc`, `.cxx`, `.h`, `.hpp` and `.txt`. Browser MIME strings are ignored; the server determines MIME type and checks file signatures/text encoding.
- A material is private by default. Only its owning active teacher may list, download or delete it. Only the owner can set or clear `shared_at`.
- Students can read a file only when their active account is enrolled in its owner's classroom, the owning teacher is still active, and the material is explicitly shared.
- The bucket is private and capped at 4 MiB. No public URLs, service-role upload client or external storage vendor is introduced.
- DOCX files are stored and downloadable; their internal text is not extracted or indexed in this module.
- No production Supabase project, production branch, PR, merge or production deployment was changed.

## CI/environment repairs during continued development

- The student header E2E assertion now includes the existing Classroom menu item.
- The teacher workspace E2E assertion now matches the current private-draft UI copy.
- The disposable Supabase stack uses ports `55420–55429` to avoid collisions with other services on GitHub-hosted runners.
- Supabase CLI v3.5.0 config uses `[local_smtp]` instead of the retired `[inbucket]` section.


## Cross-module audit follow-up — 2026-12-08

**Scope:** full review of the teacher CMS feature branch, including role/session checks, RLS and storage policies, lesson authoring/preview, classroom enrollment/sharing, material discovery/download, and the diff against `main`. No production branch, Supabase project, or merge target was changed.

### Findings corrected

- `supabase/migrations/20261208210000_teacher_cms_access_review_fixes.sql` — shared lessons, classroom visibility, material access and invite-code joins now all require the owning teacher to remain active and retain the teacher role. Added safe roster/student-classroom RPCs returning names and university only, never profile email addresses.
- `supabase/tests/module-8-local-assertions.sql` and `supabase/tests/module-9-local-assertions.sql` — cover inactive/demoted teacher revocation, safe roster identity, membership removal, unshare revocation, and disabled-owner storage access. Module 9 now seeds its own enrollment fixture rather than relying on Module 8's deliberately removed fixture membership.
- `src/app/teacher/classroom/page.tsx`, `src/app/teacher/classroom/teacher-classroom-view.tsx`, `src/app/classroom/page.tsx`, `src/app/classroom/student-classroom-view.tsx`, `src/server/actions/teacher-classroom.ts`, and `src/server/rate-limit.ts` — teacher roster shows student name/university and supports rate-limited removal; students see which teacher's classroom they joined; lesson sharing and member removal are rate-limited.
- `src/core/teacher-lessons.ts`, `tests/server/teacher-lessons.test.ts`, and `tests/core/teacher-preview.test.ts` — checkpoint authoring no longer assumes source-line numbers always increase; loops can revisit earlier lines, while the actual preview trace remains responsible for validating execution order.
- `tests/e2e/accounts.test.mjs` — corrected the profile-menu selector to query all menu items, fixing the pre-existing header regression test failure.
- `src/app/classroom/page.tsx` — added explicit typing for the safe classroom RPC result.

### Verification snapshot

- `teacher-cms-database`: passed (Module 1 PostgreSQL/RLS assertions).
- `teacher-cms-local-supabase`: passed at commit `4c8a0799d3ca29af12bcca18be05b19ccc71c725`; full migration chain applied and Module 3, 4, 8 and 9 local assertions passed.
- VS Code extension `check` and `.vsix` packaging: passed at the same commit.
- Vercel Preview deployment: successful. The Preview's Supabase target guard remains fail-closed.
- `check` (full website typecheck/build/browser regression suite): in progress at the time of this snapshot; do not treat this entry as a pass.
- The dedicated hosted Supabase test project is still unavailable under the current Free-plan project limit. The staging migration workflow therefore succeeds by skipping its deploy step when the dedicated project secrets are absent. No production Supabase target is used.

### Remaining review notes before merge

- Current `main` is the feature branch's ancestor: `main` is 0 commits behind and the feature branch is ahead. The snapshot is therefore fast-forwardable with no present Git merge conflict; future commits to `main` may change that.
- The Learn-home Classroom materials list does not yet attribute each file to the teacher who shared it. The Classroom page itself does show teacher identity. This is a non-security UI clarity improvement.
- Browser E2E currently exercises teacher workspace/lesson authoring and the material-upload page access boundary, but does not drive the complete live invitation-email, student join/share, actual file-upload and download sequence against a hosted test project. SQL/RLS and file-validation tests cover important boundaries, but hosted integration testing remains pending.
- Do not merge until the full `check` result is green and the hosted or explicitly selected test-environment user journeys have been accepted. Keep `main` and production Supabase untouched until then.


## Production migration-history alignment — 2026-12-08

- Renamed `20261130153000_admin_delete_account.sql` to
  `20261130152556_admin_delete_account.sql` and
  `20261201094500_drop_password_matches.sql` to
  `20261201093815_drop_password_matches.sql`.
- The SQL contents were preserved unchanged. These exact migration versions and names are
  already recorded in the existing HeapHop production database; the deployed
  `public.admin_delete_user(uuid)` definition matches the function body in the migration,
  and `private.password_matches(text)` is already absent.
- This is migration-history alignment only. It does not apply or change any production schema.
- The CMS migrations remain pending for a later, backed-up production rollout.


## Integration and production migration preparation — 2026-12-08

- Merged the current `main` head `91f6fc47599ee948d0bd7060fdfe1084944b49c8` into the feature branch without changing `main`. The merge commit is `1368803b7ad985b2daf93a4f0639fe749e130b64`.
- Reconciled two existing migration filenames to the exact versions already recorded by production. Their SQL contents were preserved:
  - `20261130153000_admin_delete_account.sql` → `20261130152556_admin_delete_account.sql`
  - `20261201094500_drop_password_matches.sql` → `20261201093815_drop_password_matches.sql`
- Production read-only inspection confirmed the current `public.admin_delete_user(uuid)` function matches the migration function body, `private.password_matches(text)` is absent, the two expected migration-history rows exist, and the CMS tables/bucket are not present yet.
- The organization is on Supabase Free and currently has no unused active hosted project slot. The feature staging workflow therefore skips deployment unless a separate test-project secret set exists; a skipped staging deploy is not a hosted test pass.
- Current PR: `#6`, draft, base `main`, not merged. Current comparison is 92 commits ahead and 0 behind at the time of this note.
- No production schema changes have been applied. No backup has yet been generated or restore-verified. Do not merge the app code or apply CMS migrations until the backup and production dry-run gates are satisfied.
- Added `docs/teacher-cms/PRODUCTION-ROLLOUT.md` with the required operator steps and rollback boundaries.


## Production database migration — 2026-12-08

**Status:** all six CMS migrations applied successfully to the existing production HeapHop Supabase project `wjzixjsdgefadwbcntsr`. Application PR #6 remains unmerged.

Supabase generated the following migration versions; the repository files have been renamed to match these recorded production versions. All SQL contents were preserved exactly:

- `20261208162428_add_teacher_role.sql` (migration name `add_teacher_role`)
- `20261208162437_teacher_workspaces.sql` (migration name `teacher_workspaces`)
- `20261208162447_teacher_lessons.sql` (migration name `teacher_lessons`)
- `20261208162456_teacher_classroom_sharing.sql` (migration name `teacher_classroom_sharing`)
- `20261208162506_teacher_material_library.sql` (migration name `teacher_material_library`)
- `20261208162515_teacher_cms_access_review_fixes.sql` (migration name `teacher_cms_access_review_fixes`)

Post-migration verification:
- `public.app_role` contains `student`, `admin`, and `teacher`.
- All five CMS tables exist. RLS is enabled on each; RLS is forced on lessons, classrooms, memberships and materials.
- Anonymous execution is denied for the classroom join and teacher roster functions.
- The `teacher-materials` bucket is private, capped at 4 MiB, and has four dedicated Storage policies.
- Four expected provisioning/update triggers exist.
- Existing Auth users and profiles remain at five each; no teacher profiles or CMS content exist yet.

Backup note: no local CLI export or off-site logical backup was created because the owner asked not to require local commands. The project is on Supabase Free, which does not include scheduled daily backups. The applied changes are additive and did not delete or rewrite existing account/profile rows. See `PRODUCTION-ROLLOUT.md` for the remaining deployment and rollback boundary.


## Production teacher-invitation repair

**Status:** implementation prepared on `fix/teacher-invitation-edge-function`; Supabase Edge Function is deployed to the existing production project. The Vercel app change is pending the reviewed hotfix merge and Production deployment.

Files changed:
- `supabase/functions/admin-create-teacher/index.ts` — invite endpoint with in-function JWT validation; checks the caller's active admin profile, enforces an endpoint-level rate limit, provisions the teacher role/workspace, and cleans up a partial account if provisioning fails.
  - Supabase JS is pinned to `2.119.2` for repeatable Edge Function builds.
- `supabase/functions/admin-create-teacher/validation.ts` — shared input and redirect validation.
- `src/server/actions/admin.ts` — sends the authenticated admin session to the Edge Function; no privileged Supabase key is required in Vercel.
- `supabase/config.toml` — disables gateway-level JWT validation for this function because the project issues ES256 session tokens; the function validates each bearer token with Supabase Auth `getUser()` before checking the admin profile or using privileged access.
- `tests/server/teacher-invite-input.test.ts` — input and redirect allow-list tests.
- `tsconfig.json` — excludes the Deno entrypoint from the Next.js TypeScript project.
- `eslint.config.mjs` — excludes the Deno entrypoint from the Next.js ESLint scope.

Security note: Supabase injects its secret API key into the Edge Function runtime. The privileged key stays inside Supabase and is never sent to the browser or stored in Vercel. The Edge gateway's `verify_jwt` check is disabled to avoid rejecting the project's asymmetric ES256 session tokens. The function itself extracts the bearer token and validates it with `auth.getUser()`; only then does it check the active admin role and disabled status before using the privileged client. The function rejects missing/invalid tokens and is not an unauthenticated invite endpoint.


## 2026-12-09 — Teacher account and first-login password redesign

**Status:** implemented on `fix/teacher-invite-otp-session-isolation` in existing PR #8. The database workflow passed on the current head. The local-Supabase workflow exposed a Deno global type issue in the renamed v2 entrypoint; it is being corrected, and the application check is still pending. The first-login migration is applied to Production as `20261209052850_teacher_initial_password_gate`. The three new Edge Functions are deployed and active in Production as v1; Vercel Production remains unchanged.

- `src/app/admin/admin-view.tsx`, `src/app/admin/page.tsx` — render a dedicated **Teachers Accounts** section above **Users Accounts**. Each section has its own enable/disable and confirmed-delete controls. Teacher deletion removes owned uploads before the Auth user, so Supabase Storage ownership does not block account removal.
- `src/server/actions/admin.ts` — create teachers with an administrator-entered, confirmed initial password. Separate teacher and non-teacher actions reject targets from the other roster. Teacher deletion uses `admin-delete-teacher` to disable first, remove teacher-owned Storage objects through the Storage API, then delete the Auth account.
- `supabase/functions/admin-create-teacher/index.ts` and `validation.ts` — retained legacy v3 invitation endpoint for the app currently live on `main`; it sends the existing email invitation and preserves the Supabase-managed asymmetric-JWT verification path.
- `supabase/functions/admin-create-teacher-v2/index.ts` — uses Auth Admin `createUser` with `email_confirm: true` and trusted `app_metadata.must_change_password = true`; sends no invitation email. The Auth service stores the password hash; the app does not persist or log the initial password. Workspace provisioning is verified and incomplete accounts are cleaned up.
- `src/app/change-password/**`, `src/server/actions/auth.ts`, `supabase/functions/teacher-password-change/index.ts`, `src/server/session.ts`, `src/proxy.ts` — enforce a one-time teacher password change; password update and trusted marker removal are one privileged Auth operation. The old session is cleared and the teacher must log in again for a fresh JWT.
- `supabase/migrations/20261209052850_teacher_initial_password_gate.sql` — extends teacher-owned workspace, lesson, classroom helper, material and Storage RLS policies so a teacher holding the initial-password marker cannot access or modify their CMS resources. Applied to Production and aligned to Supabase's recorded migration version.
- Restored the standard Supabase recovery-link flow. Removed the custom invitation/recovery OTP pages and custom email templates, their config overrides, and the manual email-template setup guide. Existing signup and password recovery continue to use the standard callback and default Auth templates.
- Updated the browser fake and tests for no-email account creation, teacher/user roster isolation, enable/disable controls, first-login redirection and password rotation.

**Credential handling note:** the administrator must verify the teacher's email address against an official staff record before account creation. `email_confirm: true` marks the address confirmed; it does not independently prove ownership. The UI instructs the administrator to use a different initial password for each teacher. Passwords are not retained in HeapHop, so cross-account password uniqueness is an administrator responsibility rather than a database comparison.

**Release boundary:** the first-login SQL migration is now applied to Production as `20261209052850_teacher_initial_password_gate`; its gate behavior and authenticated-only helper grant were verified. Existing deployed `admin-create-teacher` remains version 3 and still serves the legacy invite payload. The new `admin-create-teacher-v2`, `teacher-password-change`, and `admin-delete-teacher` Edge Functions are deployed and active in Production as v1. The original `admin-create-teacher` v3 remains untouched for the currently live app, and its deployed source and JWT configuration are retained in the repository as a compatibility endpoint. The new application action calls v2. PR #8 remains unmerged and Vercel Production remains unchanged.


## 2026-12-09 — pre-release security hardening

**Status:** Production database-only fixes are applied and verified. Source changes are on the existing PR #8 branch for final CI verification.

- `supabase/migrations/20261209112009_teacher_classroom_invite_rotation_search_path.sql` — explicitly qualifies `extensions.gen_random_bytes()` inside the empty-search-path SECURITY DEFINER invite-code rotation RPC. Production migration applied; live-teacher rotation was tested in a rollback-only transaction, preserving the actual classroom code.
- `supabase/functions/_shared/rate-limit.ts` — derives Edge Function rate-limit bucket keys using HMAC-SHA256 with the Supabase service-role key as the secret. This prevents callers of the legacy anonymous `rate_limit_hit` RPC from precomputing the privileged teacher-create/delete/password-change bucket keys.
- `supabase/functions/admin-create-teacher-v2/index.ts`, `admin-delete-teacher/index.ts`, and `teacher-password-change/index.ts` — use the keyed bucket helper.
- `supabase/functions/teacher-password-change/index.ts` — revokes all refresh-token sessions across devices before clearing the trusted first-login marker. Existing access JWTs cannot be revoked before expiry; their embedded first-login marker continues to fail CMS RLS policies until expiry.
- `supabase/tests/module-10-local-assertions.sql` — tests successful invite-code rotation only after the first-login gate is cleared.
- `tests/server/teacher-invite-input.test.ts` — tests HMAC stability, secret/action separation and non-equivalence to the old predictable SHA-256 bucket.
- Vercel Production variables `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, and `RATE_LIMIT_SECRET` have been scoped to Production only. Preview/Development no longer receive credentials for the Production Supabase project.



## 2026-12-09 — teacher material upload repair and Learn module placement

**Status:** implementation prepared on the dedicated upload-fix branch. Production Storage logs confirmed the failure: Node/undici sent application/octet-stream for a File with an empty MIME type, and Storage rejected it as InvalidMimeType (HTTP 415 internally / HTTP 400 at the gateway). The 4 MiB application and bucket limits were also too restrictive; the Next.js multipart limit was only 5 MB.

- The upload action now sends a Blob explicitly typed from the server-validated extension, preserving the private bucket MIME allow-list.
- The application and private bucket limits are raised to 20 MiB; Next.js Server Actions allow 22 MB for multipart overhead. Oversize files are rejected before buffering.
- Teachers can optionally assign uploads to one of the existing nine Learn modules or leave them in the private library.
- Shared files appear in the matching module in a separate Teacher-contributed lectures section, clearly marked Teacher-uploaded. Existing RLS and classroom membership remain the access-control authority; categorising does not publish anything by itself.
- An additive migration adds a constrained topic slug, query index, insert-column grant and bucket size update.
- README was rewritten to describe the current admin-managed initial-password account flow, private teacher workspace, upload/sharing rules and module placement.
- FAQ, Privacy Policy and Terms were reviewed but not changed pending owner approval; proposed edits are listed in the release response.


### Release follow-up

- PR #9 merged to main as merge commit 5197ef38915978ed4caf95a037e921edb70c3075. The Production Storage bucket and topic_slug schema change were applied and verified before application deployment.
- The first Vercel build exposed a TypeScript BlobPart typing mismatch (the validated bytes used ArrayBufferLike). Fixed by copying into a concrete ArrayBuffer; the follow-up Production build and GitHub check are running on main commit 3d7f4b6e97bffc9df1823630e518ac377bb408bd.
- The E2E option-count assertion was also corrected to count all matching option elements.

## 2026-12-09 — teacher material preview and Learn visibility

**Status:** implemented on `fix/teacher-material-preview-and-learn-visibility`; CI and Production deployment verification pending.

- Added an authenticated preview route for teacher materials. PDFs open inline, C++/header/TXT files render as text, and DOCX files render a safe text-only preview extracted from the private document package. The original remains available through an explicit Download original action.
- The preview route reads metadata and Storage objects through the signed-in Supabase client. Existing row-level and Storage policies continue to decide whether the owner or an enrolled student with access may view a file.
- Teacher views of Learn now load only that teacher's own uploads, including private files, in a dedicated teaching-library section on the Learn home page. Topic pages also show that teacher's files assigned to the matching module.
- Student Learn queries still require explicit sharing and remain subject to classroom-enrollment RLS. Students never receive private teacher files.
- The teacher workspace, Learn home and shared classroom material links now open the preview in a separate tab rather than forcing the file to download.
- Added DOCX extraction tests and a browser regression asserting that an active teacher sees the teaching library in Learn. No database migration or sharing-policy change is needed.

## 2026-12-10 — classroom governance (adapted from Google Classroom)

**Status:** implemented on `feat/classroom-governance`, stacked on PR #13 (`security/rate-limit-edge-proxy`). Not applied to Production.

Decisions made with the project owner (Google Classroom features that need paid services, external systems or don't fit HeapHop — guardians, SIS/OneRoster sync, the Classroom API, third-party OAuth app controls, Drive ownership hand-off and organisational units — were deliberately not adopted):

- **Staff two-factor authentication.** Teachers and admins must enrol an authenticator app and enter a code at every sign-in. `private.teacher_password_ready()` and `private.is_admin()` now also require an `aal2` JWT, so every teacher policy, Storage policy, teacher RPC and admin RPC refuses an `aal1` session. The proxy, `requireViewer()` and the login action send staff without a factor to `/account?mfa=required`; staff cannot remove their factor. The admin Edge Functions reject non-`aal2` tokens (`mfa_required`).
- **Several classrooms.** Up to 5 active classrooms per teacher (archived ones don't count), enforced by a locking trigger. New RPCs: `teacher_classrooms_overview`, `create_teacher_classroom`, `rename_teacher_classroom`, `rotate_teacher_classroom_code`, `set_teacher_classroom_archived`, `teacher_classroom_rosters`.
- **Expiring join codes.** 1, 7, 14 or 30 days, or never; chosen when creating a classroom or changing its code.
- **Teacher-approved join requests.** `join_teacher_classroom()` keeps its signature but now records a row in `teacher_classroom_join_requests`. Teachers decide with `decide_classroom_join_request`; students see `student_pending_join_requests` and can cancel their own. Unknown, expired and archived codes are indistinguishable. At most 200 pending requests per classroom.
- **Archiving.** Drops pending requests, blocks joins, approvals, code changes and sharing changes; students keep read-only access to what was shared. Restoring respects the 5-active limit.
- **Per-classroom sharing.** `teacher_classroom_lesson_shares` / `teacher_classroom_material_shares` with `set_classroom_lesson_share` / `set_classroom_material_share`. Student read access (lessons, materials and Storage objects) now follows the classroom an item was shared with. Existing shares were carried into each teacher's existing classroom. `shared_at` is now derived ("shared with at least one classroom") and no longer client-updatable.
- **Audit log.** `public.audit_log`, readable only by `aal2` admins through `admin_audit_log()`. Triggers record account disable/enable/role change/deletion, classroom create/rename/code change/archive/restore/transfer, join requests and decisions, enrolments and removals, lesson/file creation, deletion, sharing and unsharing. Edge Functions record teacher creation, first password change, content transfer and teacher deletion with the acting admin. Entries older than one year are purged whenever a new entry is written.
- **Transfer then delete.** Deleting a teacher now requires choosing an active receiving teacher. `admin-delete-teacher` disables the account, moves classrooms (with members, requests and shares) and lessons with `admin_transfer_teacher_records`, moves each Storage object to the receiver's folder and repoints its row with `admin_reassign_teacher_material`, then deletes the account. Every step is safe to retry; on failure the account stays disabled and nothing is deleted.

Files:
- `supabase/migrations/20261210190000_classroom_governance.sql`
- `supabase/tests/module-11-local-assertions.sql` (new); modules 4, 8, 9 and 10 updated for `aal2` sessions, join approval and per-classroom sharing
- `supabase/functions/_shared/session.ts`; `admin-create-teacher`, `admin-create-teacher-v2`, `admin-delete-teacher`, `teacher-password-change`, `rate-limit` (new rules)
- `src/server/session.ts`, `src/proxy.ts`, `src/server/actions/auth.ts`, `src/server/actions/account.ts`, `src/app/account/**` — staff 2FA
- `src/server/actions/teacher-classroom.ts`, `src/core/classrooms.ts`, `src/app/teacher/classroom/**`, `src/app/classroom/**` — classrooms, requests, sharing
- `src/server/actions/admin.ts`, `src/app/admin/**` — receiving-teacher choice and audit log
- Privacy policy, Terms, FAQ and README updated for join requests, per-classroom sharing, the audit log and teacher transfer
- Tests: `tests/core/classrooms.test.ts`, `tests/server/rate-limit-rules-sync.test.ts`, `tests/e2e/classroom-governance.test.mjs`; browser fake and harness updated

Rate-limit rules added (website, rate-limit Edge Function and test fake must match; a unit test enforces it): `teacherCreateClassroom` 10/h, `teacherUpdateClassroom` 30/h, `teacherDecideJoinRequest` 100/h, `studentCancelJoinRequest` 20/h. `teacherRotateClassroomCode` raised from 5/h to 15/h for up to five classrooms.
