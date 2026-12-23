-- AJ TV movie parts upload and in-player part selection.
alter table public.aj_movies
  add column if not exists parts jsonb not null default '[]'::jsonb;

do $$ begin
  if not exists (select 1 from pg_constraint where conname='aj_movies_parts_array_check') then
    alter table public.aj_movies
      add constraint aj_movies_parts_array_check
      check (jsonb_typeof(parts) = 'array');
  end if;
end $$;

comment on column public.aj_movies.parts is
  'Ordered movie parts uploaded to Bunny Stream; each item contains part_number, title and video_url.';
