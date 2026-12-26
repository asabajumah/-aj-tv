-- Coupons, plan download allowances, subscription bonuses and protected download accounting.
alter table public.aj_payments add column if not exists list_price_ugx integer;
alter table public.aj_payments add column if not exists discount_ugx integer not null default 0;
alter table public.aj_payments add column if not exists coupon_code text;
alter table public.aj_payments add column if not exists coupon_id uuid;
alter table public.aj_payments add column if not exists bonus_days integer not null default 0;
alter table public.aj_payments add column if not exists bonus_downloads integer not null default 0;
alter table public.aj_subscriptions add column if not exists bonus_downloads integer not null default 0;
create table if not exists public.aj_coupons (
 id uuid primary key default gen_random_uuid(), code text not null unique, description text not null default '',
 discount_percent integer not null default 0 check (discount_percent between 0 and 99),
 bonus_days integer not null default 0 check (bonus_days >= 0), bonus_downloads integer not null default 0 check (bonus_downloads >= 0),
 max_redemptions integer, allowed_plan_codes text[] not null default '{}', starts_at timestamptz, expires_at timestamptz,
 is_active boolean not null default true, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index if not exists aj_coupons_active_idx on public.aj_coupons(is_active,expires_at);
do $$ begin if not exists(select 1 from pg_constraint where conname='aj_payments_coupon_id_fkey') then alter table public.aj_payments add constraint aj_payments_coupon_id_fkey foreign key (coupon_id) references public.aj_coupons(id) on delete set null; end if; end $$;
create table if not exists public.aj_download_events (
 id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade,
 movie_id uuid not null references public.aj_movies(id) on delete cascade, plan_code text not null,
 download_token text not null unique, created_at timestamptz not null default now()
);
create index if not exists aj_download_events_user_created_idx on public.aj_download_events(user_id,created_at desc);
create index if not exists aj_download_events_movie_idx on public.aj_download_events(movie_id,created_at desc);
alter table public.aj_coupons enable row level security; alter table public.aj_download_events enable row level security;
revoke all on public.aj_coupons from anon, authenticated; revoke all on public.aj_download_events from anon, authenticated;
grant all on public.aj_coupons to service_role; grant all on public.aj_download_events to service_role;
