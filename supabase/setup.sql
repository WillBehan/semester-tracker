-- Semester tracker database. Paste into the Supabase SQL editor and run it.
-- Safe to run again: it never deletes or changes saved data.
-- Also turn off new sign-ups and anonymous sign-ins in the Authentication settings.

create table if not exists public.semesters (
  id          uuid primary key default gen_random_uuid(),
  -- restrict: deleting the login must not delete the semester with it
  user_id     uuid not null default auth.uid() references auth.users (id) on delete restrict,
  name        text not null,
  setup       jsonb not null,
  progress    jsonb not null,
  version     integer not null default 1,
  updated_at  timestamptz not null default now(),
  unique (user_id, name)
);

alter table public.semesters enable row level security;

-- Signed-out visitors get nothing. Signed-in accounts cannot delete.
revoke all on public.semesters from anon, authenticated;
grant select, insert, update on public.semesters to authenticated;

drop policy if exists "read own semesters" on public.semesters;
create policy "read own semesters" on public.semesters
  for select to authenticated using ((select auth.uid()) = user_id);

drop policy if exists "add own semesters" on public.semesters;
create policy "add own semesters" on public.semesters
  for insert to authenticated with check ((select auth.uid()) = user_id);

drop policy if exists "change own semesters" on public.semesters;
create policy "change own semesters" on public.semesters
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
