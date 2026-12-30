# Security

HeapHop takes account and student-data security seriously. This page describes the protections relevant to people using the service and how to report a vulnerability.

## Account protection

- Supabase Auth manages account passwords. HeapHop does not store readable passwords.
- When the password-screening service is available, new passwords are checked against a list of known compromised passwords; matching passwords are refused.
- To change a password while signed in, use **Account → Security** and confirm the current password. To recover a forgotten password, request a reset link from the sign-in page.
- Teachers and administrators must use an authenticator app for two-step sign-in. Students may enable it voluntarily.
- Sign-in, password recovery and other sensitive account actions have protections against repeated automated attempts.
- After a password change or reset, other devices may need to sign in again after their current sessions expire.

## Student and teacher data

- Programs entered in the website Editor run in the browser. Saved programs and lesson progress are associated with the student's account.
- Teacher lesson drafts and uploaded teaching materials are private by default. Students can access teacher materials only when the teacher shares them with a classroom they have been approved to join.
- Teacher workspaces are separated, and classroom membership controls access to shared lessons and files.
- The VS Code extension runs locally in VS Code and does not require a HeapHop account.

## Reporting a vulnerability

Please report security problems privately, using GitHub's
**[Report a vulnerability](https://github.com/SAIMKAXI/HeapHop/security/advisories/new)**
button on this repository's Security tab, or by email to
**heaphop.support@gmail.com** ([open in Gmail](https://mail.google.com/mail/?view=cm&fs=1&to=heaphop.support%40gmail.com&su=Security)) with "Security" in the subject.
Do not open a public issue with the details.

Please include what you found, the steps to reproduce it, and what an attacker could do with
it. We will reply within 7 days, keep you updated while we fix it, and credit you when the fix is out if you would like that.

## Scope

- The live website: [heaphop.dev](https://heaphop.dev), including account access, the student and teacher experiences, and personal data.
- The published HeapHop VS Code extension.

Please test only with your own account and systems you control. Do not access or change other people's data, and do
not run denial-of-service or automated scanning against the service.
