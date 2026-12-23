-- AJ TV native Android Firebase Cloud Messaging device tokens.
create table if not exists public.aj_fcm_tokens (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 token text not null unique,
 platform text not null default 'android' check (platform = 'android'),
 device_id text,
 device_label text,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
-- Upgrade existing AJ TV installations whose token table predates native device metadata.
alter table public.aj_fcm_tokens add column if not exists platform text not null default 'android';
alter table public.aj_fcm_tokens add column if not exists device_id text;
alter table public.aj_fcm_tokens add column if not exists device_label text;
alter table public.aj_fcm_tokens alter column device_label set default 'AJ TV Android device';
create index if not exists aj_fcm_tokens_user_idx on public.aj_fcm_tokens(user_id);
alter table public.aj_fcm_tokens enable row level security;
-- All token reads/writes are performed by the server-side API using the service role.

-- Idempotency and delivery audit for GitHub Actions release announcements.
create table if not exists public.aj_release_announcements (
 release_tag text primary key,
 app_type text not null check (app_type in ('aj_tv','aj_tv_admin')),
 version text not null,
 build_code bigint not null,
 target_url text not null,
 status text not null default 'processing' check (status in ('processing','sent','failed')),
 in_app_sent integer not null default 0,
 web_push_sent integer not null default 0,
 fcm_sent integer not null default 0,
 created_at timestamptz not null default now(),
 sent_at timestamptz
);
alter table public.aj_release_announcements enable row level security;
-- Release announcements are inserted and updated only by the server-side API.

alter table public.aj_notifications add column if not exists image_url text;
