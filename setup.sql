-- Run this once in Sword's Supabase project: SQL Editor, paste everything, Run.
-- It makes a place for verses that only their owner can open.

create table if not exists public.verses (
  id      uuid primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  data    jsonb not null default '{}',
  updated bigint not null,
  deleted boolean not null default false
);

alter table public.verses enable row level security;
revoke all on public.verses from anon;
grant select, insert, update, delete on public.verses to authenticated;

drop policy if exists "Only my verses" on public.verses;
create policy "Only my verses" on public.verses for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
