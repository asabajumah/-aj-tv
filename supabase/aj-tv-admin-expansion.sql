-- AJ TV admin expansion: movies, moderators and audit trail
-- Run after aj-tv-billing-schema.sql and the profile/referral migrations.
create table if not exists public.aj_movies (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text not null default '',
  genre text not null default 'Drama',
  release_year integer,
  language text not null default 'Luganda',
  poster_url text not null default '',
  video_url text not null,
  is_premium boolean not null default false,
  is_published boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null
);
create index if not exists aj_movies_published_idx on public.aj_movies(is_published,created_at desc);
alter table public.aj_movies enable row level security;
-- All movie writes and admin reads are performed by the server API only.

create table if not exists public.aj_staff (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null default 'moderator' check (role in ('moderator')),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  created_by text
);
alter table public.aj_staff enable row level security;
-- No client-side policies. Staff role checks happen in the Vercel API.

create table if not exists public.aj_admin_audit (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references auth.users(id) on delete set null,
  actor_label text not null default 'admin',
  action text not null,
  target_type text,
  target_id text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists aj_admin_audit_created_idx on public.aj_admin_audit(created_at desc);
alter table public.aj_admin_audit enable row level security;
-- Audit data is private to the server-side admin API.
