-- Imports by Wilphil Duty Calculator: M-Pesa payments (STK push) that switch a pass on by themselves.
-- Run after 003_admin.sql: SQL Editor > New query > paste > Run. Safe to run again.

create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  plan text not null,
  days int,                                   -- pass length; null = lifetime
  amount_kes int not null,
  phone text not null,
  status text not null default 'pending',     -- pending, paid, failed
  message text,
  checkout_request_id text unique,
  merchant_request_id text,
  mpesa_receipt text,
  paid_amount int,
  subscription_id bigint references public.subscriptions (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists payments_user on public.payments (user_id, created_at desc);

alter table public.payments enable row level security;
drop policy if exists "own payments" on public.payments;
create policy "own payments" on public.payments for select using (auth.uid() = user_id);

-- Switches on a pass for an account. A new pass starts when the current one ends, so buying early never loses days.
create or replace function public.grant_pass(p_user uuid, p_plan text, p_days int, p_amount int, p_receipt text)
returns public.subscriptions language plpgsql security definer set search_path = public as $$
declare
  v_start timestamptz;
  v_row public.subscriptions;
begin
  select coalesce(max(expires_at), now()) into v_start from public.subscriptions where user_id = p_user and expires_at > now();
  insert into public.subscriptions (user_id, plan, starts_at, expires_at, amount_kes, mpesa_receipt)
  values (p_user, p_plan, now(), case when p_days is null then null else v_start + make_interval(days => p_days) end,
          p_amount, nullif(trim(coalesce(p_receipt, '')), ''))
  returning * into v_row;
  return v_row;
end $$;

-- The admin form now uses the same rule.
create or replace function public.admin_grant_pass(p_email text, p_plan text, p_days int, p_amount int, p_receipt text)
returns json language plpgsql security definer set search_path = public as $$
declare
  v_user uuid;
  v_row public.subscriptions;
begin
  select id into v_user from auth.users where lower(email) = lower(trim(p_email));
  if v_user is null then return json_build_object('ok', false, 'message', 'No account uses that email.'); end if;
  v_row := public.grant_pass(v_user, p_plan, p_days, p_amount, p_receipt);
  return json_build_object('ok', true, 'expires_at', v_row.expires_at);
end $$;

-- Safaricom's answer for one prompt. Runs once per payment: a repeat callback only fills in a missing receipt.
create or replace function public.complete_payment(p_checkout text, p_ok boolean, p_message text, p_receipt text, p_amount int)
returns json language plpgsql security definer set search_path = public as $$
declare
  p public.payments;
  v_sub public.subscriptions;
begin
  select * into p from public.payments where checkout_request_id = p_checkout for update;
  if p.id is null then return json_build_object('ok', false, 'message', 'unknown payment'); end if;
  if p.status <> 'pending' then
    if p.status = 'paid' and p.mpesa_receipt is null and p_receipt is not null then
      update public.payments set mpesa_receipt = p_receipt, updated_at = now() where id = p.id;
      update public.subscriptions set mpesa_receipt = p_receipt where id = p.subscription_id;
    end if;
    return json_build_object('ok', true, 'status', p.status);
  end if;
  if not p_ok then
    update public.payments set status = 'failed', message = p_message, updated_at = now() where id = p.id;
    return json_build_object('ok', true, 'status', 'failed');
  end if;
  if p_amount is not null and p_amount < p.amount_kes then
    update public.payments set status = 'failed', message = 'Paid less than the pass price.', paid_amount = p_amount, mpesa_receipt = p_receipt, updated_at = now() where id = p.id;
    return json_build_object('ok', true, 'status', 'failed');
  end if;
  v_sub := public.grant_pass(p.user_id, p.plan, p.days, coalesce(p_amount, p.amount_kes), p_receipt);
  update public.payments set status = 'paid', message = 'Paid', mpesa_receipt = p_receipt, paid_amount = coalesce(p_amount, p.amount_kes),
    subscription_id = v_sub.id, updated_at = now() where id = p.id;
  -- Keep the M-Pesa number on the profile if the account didn't have one (for example after Google sign-up).
  update public.profiles set phone = p.phone where id = p.user_id and coalesce(phone, '') = '';
  return json_build_object('ok', true, 'status', 'paid', 'expires_at', v_sub.expires_at);
end $$;

revoke all on function public.grant_pass(uuid, text, int, int, text) from public, anon, authenticated;
revoke all on function public.complete_payment(text, boolean, text, text, int) from public, anon, authenticated;
revoke all on function public.admin_grant_pass(text, text, int, int, text) from public, anon, authenticated;
grant execute on function public.grant_pass(uuid, text, int, int, text) to service_role;
grant execute on function public.complete_payment(text, boolean, text, text, int) to service_role;
grant execute on function public.admin_grant_pass(text, text, int, int, text) to service_role;
