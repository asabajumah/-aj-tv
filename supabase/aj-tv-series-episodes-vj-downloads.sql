alter table public.aj_movies
  alter column video_url drop not null,
  add column if not exists content_type text not null default 'movie',
  add column if not exists is_full_movie boolean not null default true,
  add column if not exists series_id uuid references public.aj_movies(id) on delete cascade,
  add column if not exists season_number integer,
  add column if not exists episode_number integer,
  add column if not exists episode_title text not null default '',
  add column if not exists vj_name text not null default '',
  add column if not exists download_url text not null default '';
alter table public.aj_movies alter column is_full_movie set default true;
do $$ begin
  if not exists (select 1 from pg_constraint where conname='aj_movies_content_type_check') then
    alter table public.aj_movies add constraint aj_movies_content_type_check check (content_type in ('movie','series','episode'));
  end if;
  if not exists (select 1 from pg_constraint where conname='aj_movies_series_episode_check') then
    alter table public.aj_movies add constraint aj_movies_series_episode_check check (
      (content_type='episode' and series_id is not null and episode_number is not null)
      or (content_type in ('movie','series') and series_id is null)
    );
  end if;
end $$;
alter table public.aj_vj_names add column if not exists avatar_url text;
create index if not exists aj_movies_series_id_idx on public.aj_movies(series_id, season_number, episode_number);
create index if not exists aj_movies_content_type_published_idx on public.aj_movies(content_type, is_published, created_at desc);
