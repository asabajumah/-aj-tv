-- Guest push registration and app-installation presence.
alter table public.aj_push_subscriptions alter column user_id drop not null;
alter table public.aj_push_subscriptions add column if not exists device_id text;
create index if not exists aj_push_subscriptions_device_idx on public.aj_push_subscriptions(device_id);
alter table public.aj_fcm_tokens alter column user_id drop not null;
create index if not exists aj_fcm_tokens_device_idx on public.aj_fcm_tokens(device_id);
create table if not exists public.aj_app_devices (
 id uuid primary key default gen_random_uuid(),
 device_key text not null unique,
 user_id uuid references auth.users(id) on delete set null,
 label text not null default 'AJ TV device',
 platform text not null default 'web' check (platform in ('android','ios','web')),
 first_seen timestamptz not null default now(),
 last_seen timestamptz not null default now()
);
create index if not exists aj_app_devices_last_seen_idx on public.aj_app_devices(last_seen desc);
create index if not exists aj_app_devices_user_idx on public.aj_app_devices(user_id);
alter table public.aj_app_devices enable row level security;
revoke all on public.aj_app_devices from anon, authenticated;
grant all on public.aj_app_devices to service_role;
