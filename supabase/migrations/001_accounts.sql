-- Imports by Wilphil Duty Calculator: accounts, plans and the free daily limit.
-- Run once in Supabase: SQL Editor > New query > paste > Run.

-- Profiles: one per sign-up, filled from the sign-up form.
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null default '',
  phone text not null default '',
  created_at timestamptz not null default now()
);

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, full_name, phone)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', ''),
          coalesce(new.raw_user_meta_data ->> 'phone', ''))
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Paid plans. A row with expires_at in the future (or null for lifetime) means unlimited calculations.
-- Until M-Pesa is connected, add rows by hand: Table Editor > subscriptions > Insert row.
create table if not exists public.subscriptions (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  plan text not null,                 -- DAY, MONTH, YEAR or LIFETIME (see src/lib/site.ts)
  starts_at timestamptz not null default now(),
  expires_at timestamptz,             -- null = never expires
  amount_kes integer,
  mpesa_receipt text,
  created_at timestamptz not null default now()
);
create index if not exists subscriptions_user on public.subscriptions (user_id, expires_at);

-- Free usage: one row per user per Nairobi day, holding the calculations charged that day.
create table if not exists public.daily_usage (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  keys text[] not null default '{}',
  primary key (user_id, day)
);

-- Saved estimates, shown on the account page.
create table if not exists public.calculations (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  vehicle jsonb not null,
  inputs jsonb not null,
  total integer not null,
  result jsonb not null
);
create index if not exists calculations_user on public.calculations (user_id, created_at desc);

-- Row-level security: people can read their own rows. All writes go through the server (service role).
alter table public.profiles enable row level security;
alter table public.subscriptions enable row level security;
alter table public.daily_usage enable row level security;
alter table public.calculations enable row level security;

drop policy if exists "own profile" on public.profiles;
create policy "own profile" on public.profiles for select using (auth.uid() = id);
drop policy if exists "update own profile" on public.profiles;
create policy "update own profile" on public.profiles for update using (auth.uid() = id) with check (auth.uid() = id);
drop policy if exists "own subscriptions" on public.subscriptions;
create policy "own subscriptions" on public.subscriptions for select using (auth.uid() = user_id);
drop policy if exists "own usage" on public.daily_usage;
create policy "own usage" on public.daily_usage for select using (auth.uid() = user_id);
drop policy if exists "own calculations" on public.calculations;
create policy "own calculations" on public.calculations for select using (auth.uid() = user_id);

-- The active plan for a user, if any.
create or replace function public.active_plan(p_user uuid)
returns table (plan text, expires_at timestamptz)
language sql stable security definer set search_path = public as $$
  select s.plan, s.expires_at from public.subscriptions s
  where s.user_id = p_user and s.starts_at <= now() and (s.expires_at is null or s.expires_at > now())
  order by s.expires_at desc nulls first limit 1;
$$;

-- Records one calculation against today's allowance, atomically.
-- A repeat of a calculation already made today is free. Paid plans are unlimited.
create or replace function public.use_calculation(p_user uuid, p_day date, p_key text, p_limit int)
returns json language plpgsql security definer set search_path = public as $$
declare
  v_keys text[];
  v_plan text;
  v_expires timestamptz;
  v_unlimited boolean;
begin
  select a.plan, a.expires_at into v_plan, v_expires from public.active_plan(p_user) a;
  v_unlimited := v_plan is not null;

  insert into public.daily_usage (user_id, day) values (p_user, p_day) on conflict do nothing;
  select keys into v_keys from public.daily_usage where user_id = p_user and day = p_day for update;

  if p_key = any (v_keys) then
    return json_build_object('allowed', true, 'charged', false, 'used', cardinality(v_keys),
      'unlimited', v_unlimited, 'plan', coalesce(v_plan, 'FREE'), 'plan_expires_at', v_expires);
  end if;
  if not v_unlimited and cardinality(v_keys) >= p_limit then
    return json_build_object('allowed', false, 'charged', false, 'used', cardinality(v_keys),
      'unlimited', false, 'plan', 'FREE', 'plan_expires_at', null);
  end if;
  update public.daily_usage set keys = array_append(keys, p_key) where user_id = p_user and day = p_day;
  return json_build_object('allowed', true, 'charged', true, 'used', cardinality(v_keys) + 1,
    'unlimited', v_unlimited, 'plan', coalesce(v_plan, 'FREE'), 'plan_expires_at', v_expires);
end $$;

-- Only the server may call these.
revoke all on function public.use_calculation(uuid, date, text, int) from public, anon, authenticated;
grant execute on function public.use_calculation(uuid, date, text, int) to service_role;
revoke all on function public.active_plan(uuid) from public, anon;
revoke all on function public.active_plan(uuid) from authenticated;
grant execute on function public.active_plan(uuid) to service_role;
