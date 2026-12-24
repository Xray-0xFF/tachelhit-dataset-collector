-- YouTube video that explains the project on the home page. Hidden while empty.
alter table public.app_settings
  add column intro_video_id text check (intro_video_id ~ '^[A-Za-z0-9_-]{11}$');
grant update (intro_video_id) on public.app_settings to authenticated;
