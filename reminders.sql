-- Run this once in Sword's Supabase project: SQL Editor, paste everything, Run. Running it again is safe.
-- It remembers when each device wants its daily reminder, and checks the clock every five minutes.

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- One row for each device with reminders on. People can only open their own
create table if not exists public.reminders (
  user_id  uuid not null default auth.uid() references auth.users on delete cascade,
  endpoint text not null,                                    -- the device's private address for notifications
  at       smallint not null check (at between 0 and 1439),  -- minutes after midnight
  zone     text not null,                                    -- such as America/Chicago
  sent     text not null default '',                         -- the last day a reminder went out
  primary key (user_id, endpoint)
);
alter table public.reminders enable row level security;
revoke all on public.reminders from anon;
grant select, insert, update, delete on public.reminders to authenticated, service_role;
drop policy if exists "Only my reminders" on public.reminders;
create policy "Only my reminders" on public.reminders for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- Private values the reminder function needs. They are made here, and nobody using the app can read them
create table if not exists public.reminder_setup (
  id    boolean primary key default true check (id),
  token text not null default gen_random_uuid()::text || gen_random_uuid()::text,
  keys  jsonb
);
alter table public.reminder_setup enable row level security;
revoke all on public.reminder_setup from anon, authenticated;
grant select, update on public.reminder_setup to service_role;
insert into public.reminder_setup default values on conflict do nothing;

-- Lets the function count how many verses are ready
grant select on public.verses to service_role;

-- Every five minutes, if anyone has reminders on. The address and key below are public ones, the same as in config.js
select cron.schedule('sword-reminders', '*/5 * * * *', $$
  select net.http_post(
    url := 'https://ylndvhxqbjpxxfciyfdm.supabase.co/functions/v1/remind',
    headers := jsonb_build_object('Content-Type', 'application/json', 'apikey', 'sb_publishable_srssxZy1XtUY7dziw_69cg_4e_foEZn', 'x-sword-token', (select token from public.reminder_setup)),
    body := '{}'::jsonb,
    timeout_milliseconds := 20000
  ) where exists (select 1 from public.reminders);
$$);
-- Clears old entries from the scheduler's log once a week
select cron.schedule('sword-tidy', '0 3 * * 0', $$ delete from cron.job_run_details where end_time < now() - interval '7 days' $$);
