-- AJ TV billing, trials, subscriptions and administration
-- Run this file in Supabase SQL Editor before enabling billing.
create extension if not exists pgcrypto;

create table if not exists public.aj_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  phone text,
  created_at timestamptz not null default now()
);

create table if not exists public.aj_trial_claims (
  user_id uuid primary key references auth.users(id) on delete cascade,
  claimed_at timestamptz not null default now()
);

create table if not exists public.aj_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  plan_code text not null,
  status text not null check (status in ('trialing','active','expired','cancelled','lifetime')),
  starts_at timestamptz not null default now(),
  ends_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists aj_subscriptions_user_idx on public.aj_subscriptions(user_id, created_at desc);

create table if not exists public.aj_payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  tx_ref text not null unique,
  plan_code text not null,
  amount_ugx integer not null check (amount_ugx >= 0),
  provider text not null default 'jpesa',
  status text not null default 'pending' check (status in ('pending','review_required','verified','failed','refunded')),
  phone text,
  provider_reference text,
  request_response text,
  callback_payload jsonb,
  verified_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists aj_payments_user_idx on public.aj_payments(user_id, created_at desc);

create table if not exists public.aj_app_settings (
  setting_key text primary key,
  setting_value jsonb not null,
  updated_at timestamptz not null default now()
);
insert into public.aj_app_settings(setting_key,setting_value) values
('plans','{"two_days":{"label":"2 Days","days":2,"price":300},"one_week":{"label":"1 Week","days":7,"price":500},"two_weeks":{"label":"2 Weeks","days":14,"price":900},"one_month":{"label":"1 Month","days":30,"price":1500},"six_months":{"label":"6 Months","days":182,"price":8000},"one_year":{"label":"1 Year","days":365,"price":90000},"lifetime":{"label":"Lifetime","days":null,"price":150000}}'::jsonb),
('ads_enabled','true'::jsonb)
on conflict(setting_key) do nothing;

alter table public.aj_profiles enable row level security;
alter table public.aj_trial_claims enable row level security;
alter table public.aj_subscriptions enable row level security;
alter table public.aj_payments enable row level security;
alter table public.aj_app_settings enable row level security;

-- Users may read their own profile, subscription and payment history only.
drop policy if exists "read own profile" on public.aj_profiles;
create policy "read own profile" on public.aj_profiles for select using (auth.uid() = user_id);
drop policy if exists "insert own profile" on public.aj_profiles;
create policy "insert own profile" on public.aj_profiles for insert with check (auth.uid() = user_id);
drop policy if exists "update own profile" on public.aj_profiles;
create policy "update own profile" on public.aj_profiles for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "read own subscriptions" on public.aj_subscriptions;
create policy "read own subscriptions" on public.aj_subscriptions for select using (auth.uid() = user_id);
drop policy if exists "read own payments" on public.aj_payments;
create policy "read own payments" on public.aj_payments for select using (auth.uid() = user_id);

-- No client-side write policies for trial claims, payments, subscriptions or settings.
-- All writes are performed by the Vercel API using the server-only service role key.

-- Automatically create a public profile row for every new registered user.
create or replace function public.aj_handle_new_user()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  insert into public.aj_profiles(user_id,display_name)
  values(new.id,coalesce(new.raw_user_meta_data->>'name',split_part(coalesce(new.email,''),'@',1)))
  on conflict(user_id) do nothing;
  return new;
end;
$$;
drop trigger if exists aj_auth_user_created on auth.users;
create trigger aj_auth_user_created after insert on auth.users
for each row execute procedure public.aj_handle_new_user();


-- Backfill profile rows for accounts that existed before this trigger was installed.
insert into public.aj_profiles(user_id,display_name)
select id,coalesce(raw_user_meta_data->>'name',split_part(coalesce(email,''),'@',1))
from auth.users
on conflict(user_id) do nothing;

-- Last-seen heartbeat used by the admin dashboard. A user is considered online
-- when their last heartbeat is within the previous two minutes.
create table if not exists public.aj_user_presence (
  user_id uuid primary key references auth.users(id) on delete cascade,
  last_seen timestamptz not null default now()
);
create index if not exists aj_user_presence_last_seen_idx on public.aj_user_presence(last_seen desc);
alter table public.aj_user_presence enable row level security;
drop policy if exists "users update own presence" on public.aj_user_presence;
create policy "users update own presence" on public.aj_user_presence
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
