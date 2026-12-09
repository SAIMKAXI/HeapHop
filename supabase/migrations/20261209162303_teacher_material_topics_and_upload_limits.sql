-- Add an optional Learn module category and increase the private teacher bucket limit.
alter table public.teacher_materials add column if not exists topic_slug text;
alter table public.teacher_materials add constraint teacher_materials_topic_slug_check check (topic_slug is null or topic_slug in ('sorting','lists','doubly','stacks','queues','bst','avl','heaps','graphs'));
create index if not exists teacher_materials_shared_topic_created_idx on public.teacher_materials (topic_slug, created_at desc) where shared_at is not null and topic_slug is not null;
grant insert (topic_slug) on public.teacher_materials to authenticated;
update storage.buckets set file_size_limit = 20971520, public = false, allowed_mime_types = array['application/pdf','application/vnd.openxmlformats-officedocument.wordprocessingml.document','text/plain']::text[] where id = 'teacher-materials';
