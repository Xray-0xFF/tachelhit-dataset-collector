-- Tachelhit dataset collector: tables, constraints and indexes.

create extension if not exists pgcrypto with schema extensions;

-- Objects in "private" are never exposed through the API.
create schema if not exists private;

create type public.task_type as enum ('A', 'B', 'C', 'T');
create type public.submission_status as enum
  ('uploading', 'pending', 'approved', 'rejected', 'needs_correction', 'withdrawn');
create type public.check_state as enum ('unchecked', 'verified', 'issue');
create type public.script_code as enum ('arabic', 'tifinagh', 'latin');
-- ISO 639 codes, as listed on page 22 of the catalog PDF.
create type public.language_code as enum ('shi', 'ary', 'ar', 'fr', 'en');

-- ---------------------------------------------------------------- catalog

create table public.catalog_categories (
  id text primary key check (id ~ '^\d{2}$'),
  name_ar text not null,
  name_fr text,
  name_en text,
  opening_question_ar text,
  sort_order integer not null
);

create table public.catalog_topics (
  topic_id text primary key check (topic_id ~ '^\d{2}\.\d{2}$'),
  category_id text not null references public.catalog_categories (id),
  title_ar text not null,
  opening_question_ar text,
  supports_a boolean not null,
  supports_b boolean not null,
  supports_c boolean not null,
  sort_order integer not null,
  is_active boolean not null default true,
  check (left(topic_id, 2) = category_id)
);
create index catalog_topics_category_idx on public.catalog_topics (category_id, sort_order);

-- Texts added by the administrator for type C. Never part of the PDF catalog.
create table public.reading_passages (
  id uuid primary key default gen_random_uuid(),
  topic_id text not null references public.catalog_topics (topic_id),
  text text not null check (length(btrim(text)) between 2 and 2000),
  script public.script_code not null default 'arabic',
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);
create index reading_passages_topic_idx on public.reading_passages (topic_id) where is_active;

create table public.collection_targets (
  id uuid primary key default gen_random_uuid(),
  topic_id text not null references public.catalog_topics (topic_id),
  task_type public.task_type not null check (task_type in ('A', 'B', 'C')),
  target_count integer not null check (target_count between 1 and 100000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (topic_id, task_type)
);

-- ---------------------------------------------------------------- settings and people

create table public.app_settings (
  id boolean primary key default true check (id),
  submissions_open boolean not null default true,
  enabled_scripts public.script_code[] not null default '{arabic}'
    check (cardinality(enabled_scripts) > 0),
  region_suggestions text[] not null default '{}',
  allow_own_reading_text boolean not null default true,
  contact_info text check (length(contact_info) <= 300),
  max_recording_seconds integer not null default 300 check (max_recording_seconds between 10 and 1800),
  daily_upload_limit_mb integer not null default 300 check (daily_upload_limit_mb between 1 and 100000),
  -- Must equal CONSENT_VERSION in src/lib/consent.ts.
  consent_version text not null,
  updated_at timestamptz not null default now()
);
insert into public.app_settings (consent_version, region_suggestions) values
  ('2026-12-24', array[
    'Agadir - أكادير', 'Tiznit - تيزنيت', 'Taroudant - تارودانت', 'Chtouka Aït Baha - اشتوكة آيت باها',
    'Tafraout - تافراوت', 'Sidi Ifni - سيدي إفني', 'Tata - طاطا', 'Essaouira - الصويرة']);

create table public.admin_users (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

create sequence public.contributor_code_seq;
create table public.contributors (
  id uuid primary key default gen_random_uuid(),
  anonymous_code text not null unique,
  -- Hash of a random key kept in the contributor's browser. Not personal data.
  key_hash text not null unique,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- submissions

create table public.submissions (
  id uuid primary key default gen_random_uuid(),
  seq bigint generated always as identity unique,
  record_code text generated always as
    ('TCH-' || lpad(seq::text, greatest(6, length(seq::text)), '0')) stored unique,
  client_request_id uuid not null unique,
  contributor_id uuid references public.contributors (id),
  topic_id text references public.catalog_topics (topic_id),
  task_type public.task_type not null,
  status public.submission_status not null default 'uploading',
  language public.language_code not null default 'shi',
  dialect text check (length(dialect) <= 120),
  notes text check (length(notes) <= 2000),
  consent_research boolean not null check (consent_research),
  consent_public_release boolean not null default false,
  consent_voice_synthesis boolean not null default false,
  consent_adult_or_guardian boolean not null check (consent_adult_or_guardian),
  consent_version text not null,
  consented_at timestamptz not null default now(),
  content_fingerprint text,
  possible_duplicate_of uuid references public.submissions (id) on delete set null,
  submitted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Only translations may be sent without a catalog topic.
  check (topic_id is not null or task_type = 'T'),
  check (contributor_id is not null or status = 'withdrawn')
);
create index submissions_topic_idx on public.submissions (topic_id, task_type, status);
create index submissions_status_idx on public.submissions (status, created_at desc);
create index submissions_type_idx on public.submissions (task_type, created_at desc);
create index submissions_created_idx on public.submissions (created_at desc);
create index submissions_contributor_idx on public.submissions (contributor_id);
create index submissions_fingerprint_idx on public.submissions (content_fingerprint);
create index submissions_duplicate_idx on public.submissions (possible_duplicate_of);

create table public.question_answers (
  id uuid primary key default gen_random_uuid(),
  submission_id uuid not null references public.submissions (id) on delete cascade,
  position integer not null default 1,
  question_text text not null,
  question_language public.language_code not null,
  answer_text text not null,
  answer_language public.language_code not null default 'shi',
  answer_script public.script_code not null default 'arabic',
  alternative_answer text,
  context text,
  reviewed_question_text text,
  reviewed_answer_text text,
  reviewed_alternative_answer text,
  check_state public.check_state not null default 'unchecked',
  is_verified boolean generated always as (check_state = 'verified') stored,
  reviewed_at timestamptz,
  unique (submission_id, position)
);

create table public.audio_files (
  id uuid primary key default gen_random_uuid(),
  submission_id uuid not null references public.submissions (id) on delete cascade,
  question_answer_id uuid references public.question_answers (id) on delete cascade,
  storage_path text not null unique,
  original_filename text check (length(original_filename) <= 200),
  mime_type text not null,
  file_size_bytes bigint not null check (file_size_bytes > 0),
  duration_seconds numeric(8, 2) check (duration_seconds > 0),
  -- False until the server has seen the finished file in storage.
  is_stored boolean not null default false,
  check_state public.check_state not null default 'unchecked',
  is_verified boolean generated always as (check_state = 'verified') stored,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);
create index audio_files_submission_idx on public.audio_files (submission_id);
create index audio_files_qa_idx on public.audio_files (question_answer_id);
create index audio_files_created_idx on public.audio_files (created_at);

-- Type A: what the speaker said. Type C: the exact text that was read aloud.
create table public.transcriptions (
  id uuid primary key default gen_random_uuid(),
  submission_id uuid not null references public.submissions (id) on delete cascade,
  audio_file_id uuid references public.audio_files (id) on delete cascade,
  kind text not null check (kind in ('spoken', 'reading_text')),
  reading_passage_id uuid references public.reading_passages (id) on delete set null,
  original_text text not null,
  reviewed_text text,
  script public.script_code not null default 'arabic',
  translation_text text,
  translation_language public.language_code,
  reviewed_translation_text text,
  check_state public.check_state not null default 'unchecked',
  is_verified boolean generated always as (check_state = 'verified') stored,
  reviewed_at timestamptz,
  check ((translation_text is null) = (translation_language is null))
);
create index transcriptions_submission_idx on public.transcriptions (submission_id);
create index transcriptions_audio_idx on public.transcriptions (audio_file_id);
create index transcriptions_passage_idx on public.transcriptions (reading_passage_id);

create table public.translation_pairs (
  id uuid primary key default gen_random_uuid(),
  submission_id uuid not null references public.submissions (id) on delete cascade,
  position integer not null default 1,
  source_text text not null,
  source_language public.language_code not null,
  target_text text not null,
  target_language public.language_code not null,
  shi_script public.script_code not null default 'arabic',
  context text,
  reviewed_source_text text,
  reviewed_target_text text,
  check_state public.check_state not null default 'unchecked',
  is_verified boolean generated always as (check_state = 'verified') stored,
  reviewed_at timestamptz,
  unique (submission_id, position),
  check (source_language <> target_language),
  check ('shi' in (source_language, target_language))
);

create table public.reviews (
  id uuid primary key default gen_random_uuid(),
  submission_id uuid not null references public.submissions (id) on delete cascade,
  admin_user_id uuid references auth.users (id) on delete set null,
  decision text not null check (decision in ('approved', 'rejected', 'needs_correction', 'pending', 'edited')),
  review_note text check (length(review_note) <= 4000),
  created_at timestamptz not null default now()
);
create index reviews_submission_idx on public.reviews (submission_id, created_at desc);
create index reviews_admin_idx on public.reviews (admin_user_id);

-- Audio whose record is gone. The dashboard deletes these files, then clears the row.
create table public.storage_deletion_queue (
  storage_path text primary key,
  reason text not null,
  queued_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- private helpers' tables

create table private.secrets (
  id boolean primary key default true check (id),
  value text not null
);
insert into private.secrets (value) values (encode(extensions.gen_random_bytes(32), 'hex'));

create table private.rate_events (
  bucket text not null,
  key_hash text not null,
  created_at timestamptz not null default now()
);
create index rate_events_idx on private.rate_events (bucket, key_hash, created_at);

-- ---------------------------------------------------------------- triggers

create function private.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

create trigger touch before update on public.submissions
  for each row execute function private.touch_updated_at();
create trigger touch before update on public.collection_targets
  for each row execute function private.touch_updated_at();
create trigger touch before update on public.app_settings
  for each row execute function private.touch_updated_at();

-- Contribution types must match what the catalog prints beside the topic.
create function private.topic_supports(p_topic text, p_type public.task_type) returns boolean
language sql stable set search_path = '' as $$
  select coalesce((
    select case p_type when 'A' then supports_a when 'B' then supports_b
                       when 'C' then supports_c else true end
    from public.catalog_topics where topic_id = p_topic), false)
$$;

create function private.check_target_type() returns trigger
language plpgsql set search_path = '' as $$
begin
  if not private.topic_supports(new.topic_id, new.task_type) then
    raise exception 'type_not_supported';
  end if;
  return new;
end $$;
create trigger check_type before insert or update on public.collection_targets
  for each row execute function private.check_target_type();

create function private.check_passage_topic() returns trigger
language plpgsql set search_path = '' as $$
begin
  if not private.topic_supports(new.topic_id, 'C') then
    raise exception 'type_not_supported';
  end if;
  return new;
end $$;
create trigger check_topic before insert or update on public.reading_passages
  for each row execute function private.check_passage_topic();
