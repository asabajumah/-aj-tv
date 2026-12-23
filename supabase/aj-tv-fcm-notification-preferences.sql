-- AJ TV native Firebase Cloud Messaging token registry.
create table if not exists public.aj_fcm_tokens (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 token text not null unique,
 platform text not null default 'android' check (platform in ('android','ios')),
 device_id text,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create index if not exists aj_fcm_tokens_user_idx on public.aj_fcm_tokens(user_id);
alter table public.aj_fcm_tokens enable row level security;
revoke all on public.aj_fcm_tokens from anon, authenticated;
grant all on public.aj_fcm_tokens to service_role;

-- Per-user notification preferences; every category starts enabled to preserve
-- the user's previously requested all-notifications default.
create table if not exists public.aj_notification_preferences (
 user_id uuid primary key references auth.users(id) on delete cascade,
 announcements boolean not null default true,
 movies boolean not null default true,
 tv boolean not null default true,
 radio boolean not null default true,
 programmes boolean not null default true,
 app_updates boolean not null default true,
 updated_at timestamptz not null default now()
);
alter table public.aj_notification_preferences enable row level security;
revoke all on public.aj_notification_preferences from anon, authenticated;
grant all on public.aj_notification_preferences to service_role;
