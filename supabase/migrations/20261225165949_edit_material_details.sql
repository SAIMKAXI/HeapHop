-- Teachers can edit what they wrote about an uploaded file: its title, description and Learn
-- module. Additive and safe to run twice.

-- Row access is already limited by "active teachers share own materials", the update policy on this
-- table: only the active teacher who owns the file. The file's name, type, size, path, owner and
-- sharing state stay out of reach, because only these three columns are granted.
grant update (title, description, topic_slug) on public.teacher_materials to authenticated;

notify pgrst, 'reload schema';
