-- AJ TV managed TV channels and radio stations
create table if not exists public.aj_tv_channels (
 id uuid primary key default gen_random_uuid(), name text not null, country text not null default 'Worldwide',
 category text not null default 'General', website text not null default '', stream_url text not null default '',
 embed_url text not null default '', logo_text text not null default '', logo_url text not null default '',
 is_premium boolean not null default false, is_published boolean not null default true,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists public.aj_radio_stations (
 id uuid primary key default gen_random_uuid(), name text not null, country text not null default 'Worldwide',
 language text not null default '', genre text not null default '', stream_url text not null,
 website text not null default '', logo_url text not null default '', is_published boolean not null default true,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index if not exists aj_tv_channels_published_idx on public.aj_tv_channels(is_published,created_at desc);
create index if not exists aj_radio_stations_published_idx on public.aj_radio_stations(is_published,created_at desc);
alter table public.aj_tv_channels enable row level security;
alter table public.aj_radio_stations enable row level security;
-- All writes use the authenticated server-side owner API; public reads use the Vercel content API.
