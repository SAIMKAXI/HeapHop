-- Module 4: private teacher-owned lesson drafts.
--
-- Every row belongs to exactly one existing teacher workspace. Drafts are not published,
-- are not part of the official Learn catalog, and have no public/student read policy.

create table public.teacher_lessons (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.teacher_workspaces (teacher_id) on delete cascade,
  title text not null constraint teacher_lessons_title_ok
    check (char_length(btrim(title)) between 2 and 120 and title = btrim(title)),
  summary text not null default '' constraint teacher_lessons_summary_ok
    check (char_length(summary) <= 500),
  topic text not null constraint teacher_lessons_topic_ok
    check (topic in ('sorting', 'lists', 'doubly', 'stacks', 'queues', 'bst', 'avl', 'heaps', 'graphs')),
  code text not null constraint teacher_lessons_code_ok
    check (char_length(code) between 1 and 20000 and char_length(btrim(code)) > 0),
  program_input text not null default '' constraint teacher_lessons_input_ok
    check (char_length(program_input) <= 5000),
  checkpoints jsonb not null default '[]'::jsonb constraint teacher_lessons_checkpoints_ok
    check (jsonb_typeof(checkpoints) = 'array' and jsonb_array_length(checkpoints) <= 100),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.teacher_lessons is 'Private, unpublished lesson drafts owned by one active teacher workspace.';
comment on column public.teacher_lessons.teacher_id is 'The teacher profile that owns this private lesson. It cannot be reassigned by clients.';
comment on column public.teacher_lessons.checkpoints is 'Structured guided-lesson checkpoints. Draft editor stores an empty array until checkpoint authoring is added.';

create index teacher_lessons_owner_updated_idx on public.teacher_lessons (teacher_id, updated_at desc);

alter table public.teacher_lessons enable row level security;
alter table public.teacher_lessons force row level security;

revoke all on public.teacher_lessons from anon, authenticated;
grant select, delete on public.teacher_lessons to authenticated;
grant insert (teacher_id, title, summary, topic, code, program_input, checkpoints) on public.teacher_lessons to authenticated;
grant update (title, summary, topic, code, program_input, checkpoints) on public.teacher_lessons to authenticated;

create policy "active teachers read own lesson drafts"
  on public.teacher_lessons for select to authenticated
  using (
    teacher_id = (select auth.uid())
    and exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.role = 'teacher'::public.app_role and not p.disabled
    )
  );

create policy "active teachers create own lesson drafts"
  on public.teacher_lessons for insert to authenticated
  with check (
    teacher_id = (select auth.uid())
    and exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.role = 'teacher'::public.app_role and not p.disabled
    )
  );

create policy "active teachers update own lesson drafts"
  on public.teacher_lessons for update to authenticated
  using (
    teacher_id = (select auth.uid())
    and exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.role = 'teacher'::public.app_role and not p.disabled
    )
  )
  with check (
    teacher_id = (select auth.uid())
    and exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.role = 'teacher'::public.app_role and not p.disabled
    )
  );

create policy "active teachers delete own lesson drafts"
  on public.teacher_lessons for delete to authenticated
  using (
    teacher_id = (select auth.uid())
    and exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.role = 'teacher'::public.app_role and not p.disabled
    )
  );

create or replace function private.touch_teacher_lesson_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

revoke all on function private.touch_teacher_lesson_updated_at() from public, anon, authenticated;

create trigger teacher_lessons_touch_updated_at
  before update on public.teacher_lessons for each row
  execute function private.touch_teacher_lesson_updated_at();
