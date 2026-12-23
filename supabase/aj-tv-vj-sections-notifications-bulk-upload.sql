-- AJ TV VJ sections, view ranking, content notifications and upload defaults.
alter table public.aj_movies
  add column if not exists views_count bigint not null default 0,
  add column if not exists access_type text not null default 'premium',
  add column if not exists upload_mode text not null default 'full';

alter table public.aj_movies alter column is_premium set default true;

do $$ begin
  if not exists (select 1 from pg_constraint where conname='aj_movies_access_type_check') then
    alter table public.aj_movies add constraint aj_movies_access_type_check check (access_type in ('free','premium'));
  end if;
  if not exists (select 1 from pg_constraint where conname='aj_movies_upload_mode_check') then
    alter table public.aj_movies add constraint aj_movies_upload_mode_check check (upload_mode in ('full','parts'));
  end if;
end $$;

alter table public.aj_notifications add column if not exists image_url text;

create table if not exists public.aj_vj_profiles (
  id uuid primary key default gen_random_uuid(),
  vj_name text not null unique,
  profile_image_url text not null default '',
  updated_at timestamptz not null default now()
);
alter table public.aj_vj_profiles enable row level security;
revoke all on public.aj_vj_profiles from anon, authenticated;
grant all on public.aj_vj_profiles to service_role;

create or replace function public.aj_tv_record_view(content_id uuid)
returns void
language sql
security definer
set search_path = public
as $$
  update public.aj_movies
  set views_count = coalesce(views_count,0) + 1
  where id = content_id and is_published = true and content_type in ('movie','episode');
$$;
revoke all on function public.aj_tv_record_view(uuid) from public, anon, authenticated;
grant execute on function public.aj_tv_record_view(uuid) to service_role;

create or replace view public.aj_vj_section_stats as
select
  m.vj_name,
  count(*)::integer as movie_count,
  coalesce(sum(m.views_count),0)::bigint as all_time_views
from public.aj_movies m
where m.content_type='movie'
  and m.is_published=true
  and nullif(trim(m.vj_name),'') is not null
group by m.vj_name
having count(*) >= 50;

create index if not exists aj_movies_vj_published_views_idx
  on public.aj_movies (vj_name, views_count desc)
  where content_type='movie' and is_published=true;
create index if not exists aj_movies_duplicate_vj_title_idx
  on public.aj_movies (lower(title), lower(vj_name), content_type)
  where nullif(trim(vj_name),'') is not null and content_type in ('movie','series');
