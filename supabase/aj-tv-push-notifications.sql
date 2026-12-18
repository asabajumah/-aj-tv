-- AJ TV Web Push subscriptions for browser/PWA notifications
create table if not exists public.aj_push_subscriptions (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 endpoint text not null unique,
 subscription jsonb not null,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create index if not exists aj_push_subscriptions_user_idx on public.aj_push_subscriptions(user_id);
alter table public.aj_push_subscriptions enable row level security;
-- Subscription management and broadcasts are performed only through server-side API.
