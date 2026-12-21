-- Native Android Firebase Cloud Messaging device registrations.
-- Tokens are written and sent only by server-side API routes using the Supabase service role.
create table if not exists public.aj_fcm_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  token text not null unique,
  label text not null default 'AJ TV Android device',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists aj_fcm_tokens_user_idx on public.aj_fcm_tokens(user_id);
alter table public.aj_fcm_tokens enable row level security;

-- Poster image displayed in persistent in-app notifications.
alter table public.aj_notifications add column if not exists poster_url text;
