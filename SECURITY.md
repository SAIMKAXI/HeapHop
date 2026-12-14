# Security policy

HeapHop is used to teach Cyber Security students, so we take reports seriously.

## Security controls

The production application uses layered controls:

- **Staff two-factor sign-in and recovery:** teacher and admin accounts must use an authenticator app. A teacher who loses it is reset by the admin, who must confirm their own current code first; the admin account uses ten one-time recovery codes, stored only as SHA-256 hashes and limited to five wrong tries an hour. Every reset and recovery is audit-logged.
- **Leaked passwords:** new passwords are checked against the Have I Been Pwned range API (k-anonymity: only a 5-character SHA-1 prefix is sent). If the service is unreachable, the password is allowed rather than blocking sign-up.
- **Uploads:** teacher files go from the browser straight to private Storage through one-time signed upload links that only the teacher's own folder accepts. The server then re-reads each file, checks its type and contents, and deletes anything that fails. Files are at most 10 MiB each and 200 MiB per teacher, and `.txt` is refused.
- **Addresses:** messages after an action travel as AES-256-GCM-encrypted tokens that expire after two minutes, so a crafted address can't put words on a page. Lesson links use meaningless short codes.
- **Database functions:** RPCs that run with owner rights live in the unexposed `private` schema behind `SECURITY INVOKER` wrappers.
- **Rate limiting:** Sign-up, login, MFA verification, password recovery, and privileged teacher/admin actions use server-side limits. The Vercel server sends timestamped HMAC-SHA256 requests to the Supabase `rate-limit` Edge Function; the function validates the signature, freshness, payload bounds, allowed rule and exact policy before calling the database.
- **Rate-limit database permissions:** `public.rate_limit_hit()` is executable only by `service_role`. Direct execution by `anon` and `authenticated` is revoked. The DDL callback `public.rls_auto_enable()` is also not executable through the public API.
- **Staff MFA:** Admin and teacher database authorization requires an AAL2 (verified authenticator) session. The requirement is enforced in database authorization functions and teacher data-access gates, not only by page redirects.
- **Teacher CMS isolation:** Teacher workspaces, lessons, classroom membership, classroom-specific sharing and uploaded materials are protected by database access policies. Classroom and account operations are recorded in the admin audit log.

Deployment details and verification records:
- [Rate-limit architecture and production verification](docs/security/rate-limit-rpc-hardening.md)
- [Teacher CMS production rollout record](docs/teacher-cms/PRODUCTION-ROLLOUT.md)

## Reporting a vulnerability

Please report security problems privately, using GitHub's
**[Report a vulnerability](https://github.com/SAIMKAXI/HeapHop/security/advisories/new)**
button on this repository's Security tab, or by email to
**heaphop.support@gmail.com** ([open in Gmail](https://mail.google.com/mail/?view=cm&fs=1&to=heaphop.support%40gmail.com&su=Security)) with "Security" in the subject.
Do not open a public issue with the details.

Please include what you found, the steps to reproduce it, and what an attacker could do with
it. We will reply within 7 days, keep you updated while we fix it, and credit you when the fix
is out if you would like that.

## Scope

- The website [heaphop.vercel.app](https://heaphop.vercel.app): accounts, sign-in, the admin
  page, and anything that could expose another user's data or run code in their browser.
- The way HeapHop runs C++ in the browser: a program that escapes its sandbox, hangs the
  page, or reads data it should not.

Please test only with your own account. Do not access or change other people's data, and do
not run denial-of-service or automated scanning against the site.

Only the live website is supported: fixes are made there, not to old versions.
