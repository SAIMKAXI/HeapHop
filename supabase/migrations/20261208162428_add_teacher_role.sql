-- Module 1: introduce the teacher application role.
--
-- Keep this in its own migration. PostgreSQL does not allow a newly-added enum
-- value to be used until the transaction that adds it has committed.
-- Existing accounts and the student default remain unchanged.

alter type public.app_role
  add value if not exists 'teacher';
