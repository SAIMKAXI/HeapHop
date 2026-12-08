-- Account deletion no longer asks the admin to re-enter their password (the admin is already
-- signed in, and retyping the target's email confirms the row), so this helper is unused.
drop function if exists private.password_matches(text);
