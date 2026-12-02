-- Imports by Wilphil Duty Calculator: the owner's admin dashboard.
-- Run after 002_devices.sql: SQL Editor > New query > paste > Run. Safe to run again.
-- Who counts as an admin is set in Netlify, not here: the ADMIN_EMAILS environment variable.

-- Everything the admin page shows, in one call. Server only.
create or replace function public.admin_overview(p_days int default 30)
returns json language plpgsql stable security definer set search_path = public as $$
declare
  v_since timestamptz := now() - make_interval(days => p_days);
  v_today date := (now() at time zone 'Africa/Nairobi')::date;
begin
  return json_build_object(
    'totals', json_build_object(
      'users', (select count(*) from auth.users),
      'users_7d', (select count(*) from auth.users where created_at > now() - interval '7 days'),
      'users_period', (select count(*) from auth.users where created_at > v_since),
      'checks', (select count(*) from public.calculations),
      'checks_today', (select count(*) from public.calculations where (created_at at time zone 'Africa/Nairobi')::date = v_today),
      'checks_period', (select count(*) from public.calculations where created_at > v_since),
      'guest_checks', (select count(*) from public.devices where guest_key is not null),
      'devices', (select count(*) from public.devices),
      'active_passes', (select count(distinct user_id) from public.subscriptions where starts_at <= now() and (expires_at is null or expires_at > now())),
      'revenue', (select coalesce(sum(amount_kes), 0) from public.subscriptions),
      'revenue_period', (select coalesce(sum(amount_kes), 0) from public.subscriptions where created_at > v_since)
    ),
    'daily', (
      select coalesce(json_agg(json_build_object('day', g.day::date, 'checks', coalesce(c.n, 0), 'signups', coalesce(u.n, 0)) order by g.day), '[]')
      from generate_series(v_today - (p_days - 1), v_today, interval '1 day') as g(day)
      left join (select (created_at at time zone 'Africa/Nairobi')::date as d, count(*) as n from public.calculations where created_at > v_since group by 1) c on c.d = g.day::date
      left join (select (created_at at time zone 'Africa/Nairobi')::date as d, count(*) as n from auth.users where created_at > v_since group by 1) u on u.d = g.day::date
    ),
    'top_cars', (
      select coalesce(json_agg(t), '[]') from (
        select vehicle ->> 'make' as make, vehicle ->> 'model' as model, count(*) as checks,
               count(distinct coalesce(user_id::text, device_id::text)) as people, round(avg(total)) as avg_total
        from public.calculations where created_at > v_since
        group by 1, 2 order by checks desc, make limit 15
      ) t
    ),
    'recent_users', (
      select coalesce(json_agg(t), '[]') from (
        select u.id, u.email, u.created_at, u.last_sign_in_at, p.full_name, p.phone,
               (select count(*) from public.calculations c where c.user_id = u.id) as checks,
               (select a.plan from public.active_plan(u.id) a) as plan
        from auth.users u left join public.profiles p on p.id = u.id
        order by u.created_at desc limit 50
      ) t
    ),
    'recent_checks', (
      select coalesce(json_agg(t), '[]') from (
        select c.created_at, c.total, c.vehicle ->> 'make' as make, c.vehicle ->> 'model' as model,
               (c.inputs ->> 'yom')::int as yom, u.email, p.phone
        from public.calculations c left join auth.users u on u.id = c.user_id left join public.profiles p on p.id = c.user_id
        order by c.created_at desc limit 40
      ) t
    ),
    'payments', (
      select coalesce(json_agg(t), '[]') from (
        select s.created_at, s.plan, s.amount_kes, s.mpesa_receipt, s.expires_at, u.email
        from public.subscriptions s join auth.users u on u.id = s.user_id
        order by s.created_at desc limit 40
      ) t
    )
  );
end $$;

-- Switches on a pass for an account, by email. Used until M-Pesa checkout adds passes by itself.
create or replace function public.admin_grant_pass(p_email text, p_plan text, p_days int, p_amount int, p_receipt text)
returns json language plpgsql security definer set search_path = public as $$
declare
  v_user uuid;
  v_start timestamptz;
  v_row public.subscriptions;
begin
  select id into v_user from auth.users where lower(email) = lower(trim(p_email));
  if v_user is null then
    return json_build_object('ok', false, 'message', 'No account uses that email.');
  end if;
  -- A new pass starts when the current one ends, so buying early never loses days.
  select coalesce(max(expires_at), now()) into v_start from public.subscriptions
  where user_id = v_user and expires_at > now();
  insert into public.subscriptions (user_id, plan, starts_at, expires_at, amount_kes, mpesa_receipt)
  values (v_user, p_plan, now(), case when p_days is null then null else v_start + make_interval(days => p_days) end,
          p_amount, nullif(trim(p_receipt), ''))
  returning * into v_row;
  return json_build_object('ok', true, 'expires_at', v_row.expires_at);
end $$;

revoke all on function public.admin_overview(int) from public, anon, authenticated;
revoke all on function public.admin_grant_pass(text, text, int, int, text) from public, anon, authenticated;
grant execute on function public.admin_overview(int) to service_role;
grant execute on function public.admin_grant_pass(text, text, int, int, text) to service_role;
