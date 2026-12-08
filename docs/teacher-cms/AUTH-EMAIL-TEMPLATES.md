# HeapHop authentication email templates

HeapHop's teacher-invitation and password-recovery pages use a manually entered, six-digit email OTP. The email's **Open** link only navigates to HeapHop; it does not verify or consume the OTP.

This avoids two problems with the default `{{ .ConfirmationURL }}` flow:

- Email-security scanners can open one-time confirmation links before the recipient does.
- A Supabase Auth confirmation redirect can return session tokens in a URL fragment, which a server-side callback cannot read.

## Production setup

In the existing HeapHop Supabase project:

1. Open **Authentication → Email Templates**.
2. Open the **Invite user** template. Set its subject to `You've been invited to teach on HeapHop` and replace the body with the contents of `supabase/templates/invite.html`.
3. Open the **Reset Password** template. Set its subject to `Your HeapHop password reset code` and replace the body with the contents of `supabase/templates/recovery.html`.
4. Save both templates.

Both templates must include `{{ .Token }}` and `{{ .RedirectTo }}`. Do not use `{{ .ConfirmationURL }}` in these two templates. The redirect value is supplied by HeapHop:
- Teacher invitation: `https://heaphop.vercel.app/accept-teacher-invitation`
- Password recovery: `https://heaphop.vercel.app/reset-password`

Add these exact URLs under **Authentication → URL Configuration → Redirect URLs** if they are not already covered by an existing wildcard:
- `https://heaphop.vercel.app/accept-teacher-invitation`
- `https://heaphop.vercel.app/reset-password`

The existing application callback is still used by other email-confirmation flows.

## Local Supabase

The same templates are referenced by `supabase/config.toml` for local Supabase development.

## Release gate

The repository and Preview can be tested before switching Production. Do not enable the new invitation flow in Production until both hosted Supabase templates have been updated, because the old default invite template does not display the OTP expected by the new form.
