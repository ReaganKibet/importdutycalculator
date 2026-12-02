-- Imports by Wilphil Duty Calculator: one free check without an account, and a free tier tied to the device.
-- Run after 001_accounts.sql: SQL Editor > New query > paste > Run. Safe to run again.
--
-- A device is a phone or computer, recognised by any of: the server's cookie, the page's own id, or a browser
-- fingerprint on the same network (see src/server/device.ts). The rules:
--   * Without an account: 1 free check per device, ever. A device that has been signed in on must sign in instead.
--   * With a free account: 2 calculations a day, counted per account AND per device, so a second email on the same
--     phone finds today's free calculations already used.
--   * Paid passes are unlimited on any device.

create table if not exists public.devices (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  guest_key text,                   -- the calculation used as the free check without an account
  guest_at timestamptz
);

create table if not exists public.device_keys (
  key text primary key,             -- c:<cookie id>, l:<page id> or f:<fingerprint>@<network>
  device_id uuid not null references public.devices (id) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists device_keys_device on public.device_keys (device_id);

create table if not exists public.device_usage (
  device_id uuid not null references public.devices (id) on delete cascade,
  day date not null,
  keys text[] not null default '{}',
  primary key (device_id, day)
);

create table if not exists public.user_devices (
  user_id uuid not null references auth.users (id) on delete cascade,
  device_id uuid not null references public.devices (id) on delete cascade,
  first_seen timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  primary key (user_id, device_id)
);
create index if not exists user_devices_device on public.user_devices (device_id);

-- The guest check is saved against the device and moves into the account when that device signs in.
alter table public.calculations alter column user_id drop not null;
alter table public.calculations add column if not exists device_id uuid references public.devices (id) on delete set null;
create index if not exists calculations_unclaimed on public.calculations (device_id) where user_id is null;

-- Server only: no policies, so the anon and authenticated roles can't read or write these.
alter table public.devices enable row level security;
alter table public.device_keys enable row level security;
alter table public.device_usage enable row level security;
alter table public.user_devices enable row level security;

-- Finds the device for these keys (the first key that is known wins) or creates one, and remembers every key for it.
create or replace function public.resolve_device(p_keys text[])
returns uuid language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  select k.device_id into v from public.device_keys k
  where k.key = any (p_keys) order by array_position(p_keys, k.key) limit 1;
  if v is null then
    insert into public.devices default values returning id into v;
  end if;
  insert into public.device_keys (key, device_id) select x, v from unnest(p_keys) x on conflict (key) do nothing;
  return v;
end $$;

-- Links an account to a device and moves that device's guest estimate (last 7 days) into the account.
create or replace function public.link_device(p_user uuid, p_device uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  insert into public.user_devices (user_id, device_id) values (p_user, p_device)
  on conflict (user_id, device_id) do update set last_seen = now();
  update public.calculations set user_id = p_user
  where device_id = p_device and user_id is null and created_at > now() - interval '7 days';
end $$;

-- The one free check without an account.
create or replace function public.use_guest_check(p_device uuid, p_key text)
returns json language plpgsql security definer set search_path = public as $$
declare
  v_key text;
  v_has_account boolean;
begin
  select guest_key into v_key from public.devices where id = p_device for update;
  v_has_account := exists (select 1 from public.user_devices where device_id = p_device);
  if v_key = p_key then
    return json_build_object('allowed', true, 'charged', false, 'has_account', v_has_account);
  end if;
  if v_key is not null or v_has_account then
    return json_build_object('allowed', false, 'charged', false, 'has_account', v_has_account);
  end if;
  update public.devices set guest_key = p_key, guest_at = now() where id = p_device;
  return json_build_object('allowed', true, 'charged', true, 'has_account', false);
end $$;

-- Replaces the version from 001: now counts per account and per device.
drop function if exists public.use_calculation(uuid, date, text, int);
create or replace function public.use_calculation(p_user uuid, p_device uuid, p_day date, p_key text, p_limit int)
returns json language plpgsql security definer set search_path = public as $$
declare
  v_keys text[];
  v_dkeys text[];
  v_plan text;
  v_expires timestamptz;
  v_unlimited boolean;
  v_used int;
begin
  perform public.link_device(p_user, p_device);
  select a.plan, a.expires_at into v_plan, v_expires from public.active_plan(p_user) a;
  v_unlimited := v_plan is not null;

  insert into public.daily_usage (user_id, day) values (p_user, p_day) on conflict do nothing;
  select keys into v_keys from public.daily_usage where user_id = p_user and day = p_day for update;
  insert into public.device_usage (device_id, day) values (p_device, p_day) on conflict do nothing;
  select keys into v_dkeys from public.device_usage where device_id = p_device and day = p_day for update;
  v_used := greatest(cardinality(v_keys), cardinality(v_dkeys));

  -- Same car and dates again today: free.
  if p_key = any (v_keys) then
    return json_build_object('allowed', true, 'charged', false, 'reason', null, 'used', v_used,
      'unlimited', v_unlimited, 'plan', coalesce(v_plan, 'FREE'), 'plan_expires_at', v_expires);
  end if;

  if not v_unlimited then
    if cardinality(v_keys) >= p_limit then
      return json_build_object('allowed', false, 'charged', false, 'reason', 'ACCOUNT', 'used', v_used,
        'unlimited', false, 'plan', 'FREE', 'plan_expires_at', null);
    end if;
    if cardinality(v_dkeys) >= p_limit and not (p_key = any (v_dkeys)) then
      return json_build_object('allowed', false, 'charged', false, 'reason', 'DEVICE', 'used', v_used,
        'unlimited', false, 'plan', 'FREE', 'plan_expires_at', null);
    end if;
    if not (p_key = any (v_dkeys)) then
      update public.device_usage set keys = array_append(keys, p_key) where device_id = p_device and day = p_day;
      v_dkeys := array_append(v_dkeys, p_key);
    end if;
  end if;

  update public.daily_usage set keys = array_append(keys, p_key) where user_id = p_user and day = p_day;
  v_used := greatest(cardinality(v_keys) + 1, cardinality(v_dkeys));
  return json_build_object('allowed', true, 'charged', true, 'reason', null, 'used', v_used,
    'unlimited', v_unlimited, 'plan', coalesce(v_plan, 'FREE'), 'plan_expires_at', v_expires);
end $$;

-- What the page shows: the guest check state, and today's usage when signed in.
create or replace function public.device_status(p_user uuid, p_device uuid, p_day date, p_limit int)
returns json language plpgsql security definer set search_path = public as $$
declare
  v_guest boolean;
  v_used int;
  v_plan text;
  v_expires timestamptz;
begin
  if p_user is not null then perform public.link_device(p_user, p_device); end if;
  select guest_key is not null into v_guest from public.devices where id = p_device;
  if p_user is null then
    return json_build_object('guest_used', coalesce(v_guest, false),
      'has_account', exists (select 1 from public.user_devices where device_id = p_device), 'usage', null);
  end if;
  select a.plan, a.expires_at into v_plan, v_expires from public.active_plan(p_user) a;
  v_used := greatest(
    coalesce((select cardinality(keys) from public.daily_usage where user_id = p_user and day = p_day), 0),
    coalesce((select cardinality(keys) from public.device_usage where device_id = p_device and day = p_day), 0));
  return json_build_object('guest_used', coalesce(v_guest, false), 'has_account', true,
    'usage', json_build_object('used', v_used, 'unlimited', v_plan is not null, 'plan', coalesce(v_plan, 'FREE'), 'plan_expires_at', v_expires));
end $$;

-- Only the server may call these.
revoke all on function public.resolve_device(text[]) from public, anon, authenticated;
revoke all on function public.link_device(uuid, uuid) from public, anon, authenticated;
revoke all on function public.use_guest_check(uuid, text) from public, anon, authenticated;
revoke all on function public.use_calculation(uuid, uuid, date, text, int) from public, anon, authenticated;
revoke all on function public.device_status(uuid, uuid, date, int) from public, anon, authenticated;
grant execute on function public.resolve_device(text[]) to service_role;
grant execute on function public.link_device(uuid, uuid) to service_role;
grant execute on function public.use_guest_check(uuid, text) to service_role;
grant execute on function public.use_calculation(uuid, uuid, date, text, int) to service_role;
grant execute on function public.device_status(uuid, uuid, date, int) to service_role;
