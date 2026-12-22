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
create index if not exists aj_fcm_tokens_user_idx on public.aj_fcm_tokens(user_id);
alter table public.aj_fcm_tokens enable row level security;
-- All token reads/writes are performed by the server-side API using the service role.
