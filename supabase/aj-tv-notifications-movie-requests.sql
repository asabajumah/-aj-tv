create table if not exists public.aj_movie_requests (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 movie_title text not null check (char_length(movie_title) between 1 and 180),
 release_year integer,
 notes text,
 status text not null default 'requested' check (status in ('requested','approved','added','declined')),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create index if not exists aj_movie_requests_created_at_idx on public.aj_movie_requests(created_at desc);
create index if not exists aj_movie_requests_user_id_idx on public.aj_movie_requests(user_id);
alter table public.aj_movie_requests enable row level security;
revoke all on public.aj_movie_requests from anon, authenticated;
grant all on public.aj_movie_requests to service_role;

create table if not exists public.aj_notifications (
 id uuid primary key default gen_random_uuid(),
 user_id uuid references auth.users(id) on delete cascade,
 title text not null check (char_length(title) between 1 and 100),
 body text not null check (char_length(body) between 1 and 500),
 target_url text not null default '/',
 notification_type text not null default 'announcement',
 related_id uuid,
 is_read boolean not null default false,
 created_at timestamptz not null default now(),
 read_at timestamptz
);
create index if not exists aj_notifications_user_created_idx on public.aj_notifications(user_id, created_at desc);
create index if not exists aj_notifications_unread_idx on public.aj_notifications(user_id, is_read) where is_read = false;
alter table public.aj_notifications enable row level security;
revoke all on public.aj_notifications from anon, authenticated;
grant all on public.aj_notifications to service_role;
