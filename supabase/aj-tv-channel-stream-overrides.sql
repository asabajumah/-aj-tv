-- Preserve the original IPTV feed URL separately from the replacement stream URL.
-- Admin overrides use source_stream_url to keep matching the imported channel after feed refreshes.
alter table public.aj_tv_channels
  add column if not exists source_stream_url text;

create index if not exists aj_tv_channels_source_stream_url_idx
  on public.aj_tv_channels (source_stream_url)
  where source_stream_url is not null;
