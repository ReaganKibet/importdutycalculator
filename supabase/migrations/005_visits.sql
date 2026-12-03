-- Imports by Wilphil Duty Calculator: the site's own visit counter, shown on the admin page.
-- Run after 004_payments.sql: SQL Editor > New query > paste > Run. Safe to run again.
--
-- One row per page view, plus a row when someone taps WhatsApp, calls, emails or opens Wilphil's main website.
-- No cookies and no IP addresses: "visitor" is a hash of the random id the browser already keeps for the calculator,
-- "session" a hash of a per-tab id. Rows are written by /api/track (service role) and read only by the admin page.

create table if not exists public.site_events (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  kind text not null,                 -- view, whatsapp, call, email, wilphil
  visitor text not null,
  session text not null,
  path text not null,
  landing boolean not null default false,   -- the first page of a visit
  source text,                        -- where the visit came from (landing pages only): Google, Facebook, WhatsApp, Direct…
  referrer text,                      -- the referring site's host (landing pages only)
  device text,                        -- mobile, tablet, desktop
  os text,
  country text,
  city text
);
create index if not exists site_events_time on public.site_events (created_at desc);
create index if not exists site_events_visitor on public.site_events (visitor, created_at);

alter table public.site_events enable row level security;  -- no policies: only the server can read or write

-- Everything the "Website visits" part of the admin page shows, in one call. Server only.
create or replace function public.admin_traffic(p_days int default 30)
returns json language plpgsql stable security definer set search_path = public as $$
declare
  v_since timestamptz := now() - make_interval(days => p_days);
  v_today date := (now() at time zone 'Africa/Nairobi')::date;
begin
  return (
    with ev as (
      select *, (created_at at time zone 'Africa/Nairobi') as local_at from public.site_events where created_at > v_since
    ), views as (select * from ev where kind = 'view'),
    first_seen as (select visitor, min(created_at) as at from public.site_events group by visitor),
    checkers as (
      select distinct coalesce(user_id::text, device_id::text) as who from public.calculations
      where created_at > v_since and coalesce(user_id::text, device_id::text) is not null
    )
    select json_build_object(
      'totals', json_build_object(
        'views', (select count(*) from views),
        'visitors', (select count(distinct visitor) from views),
        'visits', (select count(distinct session) from views),
        'new_visitors', (select count(*) from first_seen where at > v_since),
        'views_today', (select count(*) from views where local_at::date = v_today),
        'visitors_today', (select count(distinct visitor) from views where local_at::date = v_today),
        'online', (select count(distinct visitor) from public.site_events where created_at > now() - interval '5 minutes'),
        'checkers', (select count(*) from checkers),
        'calc_visitors', (select count(distinct visitor) from views where path = '/calculator'),
        'whatsapp', (select count(*) from ev where kind = 'whatsapp'),
        'calls', (select count(*) from ev where kind in ('call', 'email')),
        'wilphil', (select count(*) from ev where kind = 'wilphil'),
        'signups', (select count(*) from auth.users where created_at > v_since),
        'pay_started', (select count(distinct user_id) from public.payments where created_at > v_since),
        'payers', (select count(distinct user_id) from public.subscriptions where created_at > v_since and coalesce(amount_kes, 0) > 0)
      ),
      'daily', (
        select coalesce(json_agg(json_build_object('day', g.day::date, 'visitors', coalesce(v.visitors, 0), 'views', coalesce(v.views, 0),
                                                   'checkers', coalesce(c.n, 0)) order by g.day), '[]')
        from generate_series(v_today - (p_days - 1), v_today, interval '1 day') as g(day)
        left join (select local_at::date as d, count(distinct visitor) as visitors, count(*) as views from views group by 1) v on v.d = g.day::date
        left join (select (created_at at time zone 'Africa/Nairobi')::date as d, count(distinct coalesce(user_id::text, device_id::text)) as n
                   from public.calculations where created_at > v_since group by 1) c on c.d = g.day::date
      ),
      'pages', (
        select coalesce(json_agg(t), '[]') from (
          select path, count(*) as views, count(distinct visitor) as visitors from views group by path order by views desc limit 12
        ) t
      ),
      'sources', (
        select coalesce(json_agg(t), '[]') from (
          select coalesce(source, 'Direct') as source, count(distinct session) as visits, count(distinct visitor) as visitors
          from views where landing group by 1 order by visits desc limit 12
        ) t
      ),
      'devices', (
        select coalesce(json_agg(t), '[]') from (
          select device, count(distinct visitor) as visitors from views group by device order by visitors desc
        ) t
      ),
      'systems', (
        select coalesce(json_agg(t), '[]') from (
          select os, count(distinct visitor) as visitors from views group by os order by visitors desc limit 6
        ) t
      ),
      'places', (
        select coalesce(json_agg(t), '[]') from (
          select coalesce(city, 'Unknown') as city, country, count(distinct visitor) as visitors
          from views group by 1, 2 order by visitors desc limit 12
        ) t
      ),
      'hours', (
        select coalesce(json_agg(json_build_object('hour', h, 'visitors', coalesce(n, 0)) order by h), '[]')
        from generate_series(0, 23) as h
        left join (select extract(hour from local_at)::int as hr, count(distinct visitor) as n from views group by 1) x on x.hr = h
      )
    )
  );
end $$;

revoke all on function public.admin_traffic(int) from public, anon, authenticated;
grant execute on function public.admin_traffic(int) to service_role;
