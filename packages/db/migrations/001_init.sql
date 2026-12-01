-- TrialGuard — initial schema (Postgres 13+, Supabase compatible).
--
-- Canonical tables (per the product spec): users, trials, reminders,
-- cancellation_instructions, email_ingests, subscriptions, ad_events.
-- Supporting tables (magic-link auth, sessions, push endpoints, dev outbox)
-- are additive and documented in DECISIONS.md.
--
-- Row-level access: every user-scoped table is protected by RLS policies that
-- resolve the caller's id from `request.jwt.claims` (Supabase) or from the
-- equivalent setting we set per transaction (local PGlite / direct Postgres).

-- ---------------------------------------------------------------------------
-- Supporting: migration bookkeeping
-- ---------------------------------------------------------------------------
create table if not exists schema_migrations (
  version text primary key,
  applied_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Canonical tables
-- ---------------------------------------------------------------------------
create table if not exists users (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  forwarding_address text not null unique,
  premium_status text not null default 'free' check (premium_status in ('free', 'premium', 'cancelled')),
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  -- Additive: reminder preferences.
  email_reminders_enabled boolean not null default true,
  reminder_schedule jsonb not null default '[]'::jsonb
);

create table if not exists trials (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users (id) on delete cascade,
  service_name text not null,
  trial_end_at timestamptz not null,
  charge_amount numeric(10, 2),
  currency char(3),
  cancellation_url text,
  cancellation_phone text,
  notes text,
  status text not null default 'active' check (status in ('active', 'needs_review', 'cancelled', 'charged')),
  source text not null default 'manual' check (source in ('manual', 'email', 'paste')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists trials_user_end_idx on trials (user_id, trial_end_at);
create index if not exists trials_user_status_idx on trials (user_id, status);

create table if not exists reminders (
  id uuid primary key default gen_random_uuid(),
  trial_id uuid not null references trials (id) on delete cascade,
  remind_at timestamptz not null,
  channel text not null check (channel in ('push', 'email')),
  sent_at timestamptz,
  status text not null default 'pending' check (status in ('pending', 'sent', 'cancelled', 'failed')),
  -- Additive: 'post_charge' marks the "Did I get charged?" check.
  kind text not null default 'standard' check (kind in ('standard', 'post_charge'))
);

create index if not exists reminders_due_idx on reminders (status, remind_at);
create index if not exists reminders_trial_idx on reminders (trial_id);

create table if not exists cancellation_instructions (
  id uuid primary key default gen_random_uuid(),
  service_name text not null unique,
  url text,
  phone text,
  steps_json jsonb not null default '[]'::jsonb,
  last_verified_at timestamptz
);

create table if not exists email_ingests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users (id) on delete cascade,
  from_address text,
  subject text,
  extracted_json jsonb not null default '{}'::jsonb,
  parse_confidence numeric(4, 3),
  created_at timestamptz not null default now()
);

create index if not exists email_ingests_user_idx on email_ingests (user_id, created_at desc);

create table if not exists subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users (id) on delete cascade,
  plan text not null check (plan in ('monthly', 'yearly')),
  provider text not null,
  expires_at timestamptz,
  status text not null default 'active' check (status in ('active', 'expired', 'cancelled', 'refunded'))
);

create index if not exists subscriptions_user_idx on subscriptions (user_id, status);

create table if not exists ad_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users (id) on delete cascade,
  placement text not null,
  event_type text not null,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Supporting tables (auth, push, local dev outbox)
-- ---------------------------------------------------------------------------
create table if not exists auth_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users (id) on delete cascade,
  token_hash text not null unique,
  purpose text not null default 'magic_link',
  expires_at timestamptz not null,
  consumed_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists auth_tokens_user_idx on auth_tokens (user_id);

create table if not exists sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users (id) on delete cascade,
  token_hash text not null unique,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  revoked_at timestamptz
);

create index if not exists sessions_user_idx on sessions (user_id);

create table if not exists push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users (id) on delete cascade,
  endpoint text not null,
  p256dh text,
  auth text,
  created_at timestamptz not null default now(),
  unique (user_id, endpoint)
);

create table if not exists mock_outbox (
  id uuid primary key default gen_random_uuid(),
  channel text not null,
  recipient text not null,
  subject text,
  body text,
  payload jsonb,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- updated_at maintenance
-- ---------------------------------------------------------------------------
create or replace function tg_touch_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trials_touch_updated_at on trials;
create trigger trials_touch_updated_at
  before update on trials
  for each row execute function tg_touch_updated_at();

-- ---------------------------------------------------------------------------
-- Row-level security
-- ---------------------------------------------------------------------------
-- Resolves the caller's user id from the JWT claims Supabase injects, or from
-- the setting we bind per transaction on direct connections.
create or replace function tg_user_id() returns uuid
language sql stable as $$
  select nullif(current_setting('request.jwt.claims', true)::jsonb ->> 'sub', '')::uuid
$$;

do $$
declare
  t text;
begin
  foreach t in array array[
    'users', 'trials', 'reminders', 'email_ingests', 'subscriptions',
    'ad_events', 'auth_tokens', 'sessions', 'push_subscriptions'
  ]
  loop
    execute format('alter table %I enable row level security', t);
  end loop;
end;
$$;

drop policy if exists users_self on users;
create policy users_self on users
  for all
  using (id = tg_user_id())
  with check (id = tg_user_id());

drop policy if exists trials_owner on trials;
create policy trials_owner on trials
  for all
  using (user_id = tg_user_id())
  with check (user_id = tg_user_id());

drop policy if exists reminders_owner on reminders;
create policy reminders_owner on reminders
  for all
  using (trial_id in (select id from trials where user_id = tg_user_id()))
  with check (trial_id in (select id from trials where user_id = tg_user_id()));

drop policy if exists email_ingests_owner on email_ingests;
create policy email_ingests_owner on email_ingests
  for all
  using (user_id = tg_user_id())
  with check (user_id = tg_user_id());

drop policy if exists subscriptions_owner on subscriptions;
create policy subscriptions_owner on subscriptions
  for all
  using (user_id = tg_user_id())
  with check (user_id = tg_user_id());

drop policy if exists ad_events_owner on ad_events;
create policy ad_events_owner on ad_events
  for all
  using (user_id = tg_user_id())
  with check (user_id = tg_user_id());

drop policy if exists auth_tokens_owner on auth_tokens;
create policy auth_tokens_owner on auth_tokens
  for all
  using (user_id = tg_user_id())
  with check (user_id = tg_user_id());

drop policy if exists sessions_owner on sessions;
create policy sessions_owner on sessions
  for all
  using (user_id = tg_user_id())
  with check (user_id = tg_user_id());

drop policy if exists push_subscriptions_owner on push_subscriptions;
create policy push_subscriptions_owner on push_subscriptions
  for all
  using (user_id = tg_user_id())
  with check (user_id = tg_user_id());

-- Local development role used by the PGlite driver; in Supabase the
-- `authenticated` role already exists and is granted by the platform.
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'app_user') then
    create role app_user;
  end if;
end;
$$;

do $$
declare
  r text;
begin
  foreach r in array array['app_user', 'authenticated', 'anon']
  loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('grant usage on schema public to %I', r);
      execute format('grant all on all tables in schema public to %I', r);
      execute format('grant all on all sequences in schema public to %I', r);
    end if;
  end loop;
end;
$$;
