-- AJ TV onboarding completion and subscription-based device limits
-- Run once in Supabase SQL Editor after the existing billing schema.
alter table public.aj_profiles
  add column if not exists onboarding_completed_at timestamptz;

-- Existing accounts are not treated as first-time registrations.
update public.aj_profiles
set onboarding_completed_at = coalesce(created_at, now())
where onboarding_completed_at is null
  and created_at < now() - interval '10 minutes';

create table if not exists public.aj_user_devices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  device_key text not null,
  label text not null default 'AJ TV device',
  first_seen timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  unique(user_id, device_key)
);
create index if not exists aj_user_devices_user_idx
  on public.aj_user_devices(user_id, last_seen desc);
alter table public.aj_user_devices enable row level security;
drop policy if exists "users read own devices" on public.aj_user_devices;
create policy "users read own devices" on public.aj_user_devices
  for select using (auth.uid() = user_id);
-- Device writes are performed by the Vercel API with the server-only service role key.

-- Store the device allowances with the existing editable plan catalogue.
update public.aj_app_settings
set setting_value =
  jsonb_set(
    jsonb_set(
      jsonb_set(
        jsonb_set(
          jsonb_set(
            jsonb_set(
              jsonb_set(coalesce(setting_value,'{}'::jsonb),'{two_days,max_devices}','1'::jsonb,true),
              '{one_week,max_devices}','1'::jsonb,true),
            '{two_weeks,max_devices}','2'::jsonb,true),
          '{one_month,max_devices}','3'::jsonb,true),
        '{six_months,max_devices}','5'::jsonb,true),
      '{one_year,max_devices}','8'::jsonb,true),
    '{lifetime,max_devices}','10'::jsonb,true),
  updated_at = now()
where setting_key = 'plans';
