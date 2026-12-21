-- Run this in Sword's Supabase project: SQL Editor, paste everything, Run. Running it again is safe.
-- It makes the shared area for the Us tab. Everyone who has a Sword account at this moment joins it.
-- If you add someone's account later, run this again. Your own verses and notes stay private.

-- Who shares, and the name each person goes by
create table if not exists public.people (
  user_id uuid primary key references auth.users on delete cascade,
  name    text not null default '' check (char_length(name) <= 40)
);
insert into public.people (user_id) select id from auth.users on conflict do nothing;

create or replace function public.in_us(someone uuid) returns boolean
  language sql stable security definer set search_path = ''
  as $$ select exists (select 1 from public.people where user_id = someone) $$;
revoke all on function public.in_us(uuid) from public, anon;
grant execute on function public.in_us(uuid) to authenticated;

-- Shared playlists. Either person can change them
create table if not exists public.shared (
  id      uuid primary key,
  data    jsonb not null check (pg_column_size(data) < 500000),
  updated bigint not null,
  deleted boolean not null default false
);

-- How far each person is with each shared playlist
create table if not exists public.shared_progress (
  list_id uuid not null references public.shared on delete cascade,
  user_id uuid not null default auth.uid() references public.people on delete cascade,
  steps   jsonb not null default '{}' check (pg_column_size(steps) < 100000),
  primary key (list_id, user_id)
);

-- Cheers
create table if not exists public.cheers (
  id      uuid primary key default gen_random_uuid(),
  from_id uuid not null default auth.uid() references public.people on delete cascade,
  to_id   uuid not null references public.people on delete cascade,
  message text not null check (char_length(message) between 1 and 200),
  at      timestamptz not null default now(),
  seen    boolean not null default false
);

alter table public.people enable row level security;
alter table public.shared enable row level security;
alter table public.shared_progress enable row level security;
alter table public.cheers enable row level security;
revoke all on public.people, public.shared, public.shared_progress, public.cheers from anon, authenticated;
grant select, update (name) on public.people to authenticated;
grant select, insert, update on public.shared, public.shared_progress to authenticated;
grant select, insert (to_id, message), update (seen) on public.cheers to authenticated;

drop policy if exists "See each other" on public.people;
create policy "See each other" on public.people for select to authenticated using (public.in_us((select auth.uid())));
drop policy if exists "Change my name" on public.people;
create policy "Change my name" on public.people for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

drop policy if exists "Our playlists" on public.shared;
create policy "Our playlists" on public.shared for all to authenticated
  using (public.in_us((select auth.uid()))) with check (public.in_us((select auth.uid())));

drop policy if exists "See our progress" on public.shared_progress;
create policy "See our progress" on public.shared_progress for select to authenticated using (public.in_us((select auth.uid())));
drop policy if exists "Add my progress" on public.shared_progress;
create policy "Add my progress" on public.shared_progress for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists "Change my progress" on public.shared_progress;
create policy "Change my progress" on public.shared_progress for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

drop policy if exists "See my cheers" on public.cheers;
create policy "See my cheers" on public.cheers for select to authenticated using ((select auth.uid()) in (from_id, to_id));
drop policy if exists "Send a cheer" on public.cheers;
create policy "Send a cheer" on public.cheers for insert to authenticated with check (from_id = (select auth.uid()) and to_id <> from_id);
drop policy if exists "Mark a cheer seen" on public.cheers;
create policy "Mark a cheer seen" on public.cheers for update to authenticated
  using (to_id = (select auth.uid())) with check (to_id = (select auth.uid()));

notify pgrst, 'reload schema';
