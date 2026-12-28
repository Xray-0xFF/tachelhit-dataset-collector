-- Lets one type A contribution hold up to 20 recordings, each with its own text.
-- Existing contributions keep position 1. The previous version of the website
-- keeps working after this change, so run it before publishing the new one.

alter table public.transcriptions add column position integer not null default 1;
drop index public.transcriptions_submission_idx;
alter table public.transcriptions add constraint transcriptions_submission_position_key unique (submission_id, position);

create or replace function private.submission_receipt(p_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'submission_id', s.id, 'record_code', s.record_code,
    'complete', s.status <> 'uploading',
    'withdrawal_code', case when s.status <> 'uploading' then private.withdrawal_code(s.id) end,
    'uploads', coalesce((
      select jsonb_agg(jsonb_build_object('path', a.storage_path, 'mime_type', a.mime_type)
                       order by coalesce(q.position, t.position, 0))
      from public.audio_files a left join public.question_answers q on q.id = a.question_answer_id
        left join public.transcriptions t on t.audio_file_id = a.id
      where a.submission_id = s.id and s.status = 'uploading'), '[]'::jsonb))
  from public.submissions s where s.id = p_id
$$;

create or replace function public.begin_submission(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  cfg public.app_settings;
  v_request uuid;
  v_key text;
  v_type public.task_type;
  v_topic text := nullif(p ->> 'topic_id', '');
  v_consent jsonb := coalesce(p -> 'consent', '{}');
  v_contributor uuid;
  v_id uuid := gen_random_uuid();
  v_existing public.submissions;
  v_audio jsonb := coalesce(p -> 'audio', '[]');
  v_items jsonb;
  v_item jsonb;
  v_pos integer;
  v_qa uuid;
  v_transcription uuid;
  v_audio_id uuid;
  v_ext text;
  v_size bigint;
  v_total bigint := 0;
  v_text text;
  v_translation text;
  v_passage public.reading_passages;
  v_content text := '';
  v_fingerprint text;
  v_same_person boolean;
  v_duplicate uuid;
begin
  if p is null or jsonb_typeof(p) <> 'object' or pg_column_size(p) > 200000 then
    raise exception 'invalid_request';
  end if;
  select * into cfg from public.app_settings;

  begin
    v_request := (p ->> 'client_request_id')::uuid;
  exception when others then raise exception 'invalid_request';
  end;
  v_key := p ->> 'contributor_key';
  if v_request is null or v_key is null or length(v_key) not between 32 and 128 then
    raise exception 'invalid_request';
  end if;
  v_key := private.sha256(v_key);

  -- The same request sent again (for example after a lost connection) returns the
  -- first result instead of storing the contribution twice.
  select s.* into v_existing from public.submissions s
    join public.contributors c on c.id = s.contributor_id
    where s.client_request_id = v_request and c.key_hash = v_key;
  if found then return private.submission_receipt(v_existing.id); end if;

  if not cfg.submissions_open then raise exception 'submissions_closed'; end if;
  if (v_consent -> 'research') is distinct from 'true'::jsonb
     or (v_consent -> 'adult_or_guardian') is distinct from 'true'::jsonb then
    raise exception 'consent_required';
  end if;
  if v_consent ->> 'version' is distinct from cfg.consent_version then
    raise exception 'consent_outdated';
  end if;

  if coalesce(p ->> 'task_type', '') not in ('A', 'B', 'C', 'T') then raise exception 'invalid_type'; end if;
  v_type := (p ->> 'task_type')::public.task_type;
  if v_topic is null then
    if v_type <> 'T' then raise exception 'invalid_topic'; end if;
  else
    if not exists (select 1 from public.catalog_topics where topic_id = v_topic and is_active) then
      raise exception 'invalid_topic';
    end if;
    if not private.topic_supports(v_topic, v_type) then raise exception 'type_not_supported'; end if;
  end if;

  if not private.within_rate('submit_person', v_key, 60, interval '1 hour')
     -- Generous, because mobile networks put many people behind one address.
     or not private.within_rate('submit_address', private.caller_hash(), 300, interval '1 hour') then
    raise exception 'rate_limited';
  end if;

  select id into v_contributor from public.contributors where key_hash = v_key;
  if v_contributor is null then
    insert into public.contributors (anonymous_code, key_hash)
    select 'P' || lpad(n::text, greatest(4, length(n::text)), '0'), v_key
    from (select nextval('public.contributor_code_seq') as n) x
    on conflict (key_hash) do update set key_hash = excluded.key_hash
    returning id into v_contributor;
  end if;

  insert into public.submissions
    (id, client_request_id, contributor_id, topic_id, task_type, dialect, notes,
     consent_research, consent_public_release, consent_voice_synthesis, consent_adult_or_guardian, consent_version)
  values
    (v_id, v_request, v_contributor, v_topic, v_type,
     nullif(btrim(left(p ->> 'dialect', 120)), ''), private.clean_text(p ->> 'notes', 'notes', 2000, false),
     true, coalesce(v_consent -> 'public_release' = 'true'::jsonb, false),
     coalesce(v_consent -> 'voice_synthesis' = 'true'::jsonb, false), true, cfg.consent_version);

  -- Text, by contribution type.
  if v_type in ('A', 'C') then
    -- Type A may hold several recordings, each with its own text. A single
    -- "transcription" is still accepted, and is the only form for type C.
    v_items := case when v_type = 'A' and p ? 'transcriptions' then p -> 'transcriptions'
                    else jsonb_build_array(coalesce(p -> 'transcription', '{}')) end;
    if jsonb_typeof(v_items) <> 'array' or jsonb_array_length(v_items) not between 1 and 20 then
      raise exception 'text_required' using detail = 'transcription';
    end if;
    if jsonb_typeof(v_audio) <> 'array' or jsonb_array_length(v_audio) <> jsonb_array_length(v_items) then
      raise exception 'audio_required';
    end if;

    for v_item, v_pos in select value, ordinality from jsonb_array_elements(v_items) with ordinality loop
      if v_type = 'C' and nullif(v_item ->> 'passage_id', '') is not null then
        select * into v_passage from public.reading_passages
          where id::text = v_item ->> 'passage_id' and topic_id = v_topic and is_active;
        if not found then raise exception 'invalid_passage'; end if;
        v_text := v_passage.text;
      else
        if v_type = 'C' and not cfg.allow_own_reading_text then raise exception 'invalid_passage'; end if;
        v_text := private.clean_text(v_item ->> 'text', 'transcription', 10000, true);
      end if;

      v_translation := case when v_type = 'A'
        then private.clean_text(v_item ->> 'translation_text', 'translation', 10000, false) end;
      if v_translation is not null and coalesce(v_item ->> 'translation_language', 'shi') = 'shi' then
        raise exception 'invalid_language';
      end if;

      insert into public.transcriptions
        (submission_id, position, kind, reading_passage_id, original_text, script, translation_text, translation_language)
      values
        (v_id, v_pos, case v_type when 'A' then 'spoken' else 'reading_text' end, v_passage.id, v_text,
         case when v_passage.id is null then private.check_script(v_item ->> 'script') else v_passage.script end,
         v_translation,
         case when v_translation is not null then private.check_language(v_item ->> 'translation_language') end);
      v_content := case when v_pos = 1 then v_text else v_content || '|' || v_text end;
    end loop;

  elsif v_type = 'B' then
    if jsonb_typeof(p -> 'question_answers') is distinct from 'array'
       or jsonb_array_length(p -> 'question_answers') not between 1 and 20 then
      raise exception 'text_required' using detail = 'question';
    end if;
    for v_item, v_pos in select value, ordinality from jsonb_array_elements(p -> 'question_answers') with ordinality loop
      insert into public.question_answers
        (submission_id, position, question_text, question_language, answer_text, answer_script, alternative_answer, context)
      values
        (v_id, v_pos, private.clean_text(v_item ->> 'question_text', 'question', 5000, true),
         private.check_language(v_item ->> 'question_language'),
         private.clean_text(v_item ->> 'answer_text', 'answer', 10000, true),
         private.check_script(v_item ->> 'answer_script'),
         private.clean_text(v_item ->> 'alternative_answer', 'alternative', 10000, false),
         private.clean_text(v_item ->> 'context', 'context', 5000, false));
      v_content := v_content || '|' || (v_item ->> 'question_text') || '|' || (v_item ->> 'answer_text');
    end loop;

  else
    if jsonb_typeof(p -> 'translations') is distinct from 'array'
       or jsonb_array_length(p -> 'translations') not between 1 and 20 then
      raise exception 'text_required' using detail = 'source';
    end if;
    if jsonb_array_length(v_audio) > 0 then raise exception 'invalid_request'; end if;
    for v_item, v_pos in select value, ordinality from jsonb_array_elements(p -> 'translations') with ordinality loop
      if private.check_language(v_item ->> 'source_language') = private.check_language(v_item ->> 'target_language')
         or 'shi' not in (v_item ->> 'source_language', v_item ->> 'target_language') then
        raise exception 'invalid_language';
      end if;
      insert into public.translation_pairs
        (submission_id, position, source_text, source_language, target_text, target_language, shi_script, context)
      values
        (v_id, v_pos, private.clean_text(v_item ->> 'source_text', 'source', 5000, true),
         (v_item ->> 'source_language')::public.language_code,
         private.clean_text(v_item ->> 'target_text', 'target', 5000, true),
         (v_item ->> 'target_language')::public.language_code,
         private.check_script(v_item ->> 'shi_script'),
         private.clean_text(v_item ->> 'context', 'context', 5000, false));
      v_content := v_content || '|' || (v_item ->> 'source_text') || '|' || (v_item ->> 'target_text');
    end loop;
  end if;

  -- Expected audio. Paths are chosen here, never by the browser.
  if jsonb_typeof(v_audio) <> 'array' or jsonb_array_length(v_audio) > 20 then
    raise exception 'invalid_request';
  end if;
  for v_item in select value from jsonb_array_elements(v_audio) loop
    v_ext := private.extension_for(v_item ->> 'mime_type');
    if v_ext is null then raise exception 'audio_type'; end if;
    if coalesce(v_item ->> 'size_bytes', '') !~ '^\d{1,12}$' then raise exception 'invalid_request'; end if;
    v_size := (v_item ->> 'size_bytes')::bigint;
    if v_size < 1000 then raise exception 'audio_empty'; end if;
    if v_size > 25 * 1024 * 1024 then raise exception 'audio_too_large'; end if;
    v_total := v_total + v_size;

    v_qa := null;
    if v_type = 'B' then
      select id into v_qa from public.question_answers
        where submission_id = v_id and position::text = v_item ->> 'question_position';
      if v_qa is null then raise exception 'invalid_request'; end if;
      if exists (select 1 from public.audio_files where question_answer_id = v_qa) then
        raise exception 'invalid_request';
      end if;
    end if;

    if v_type in ('A', 'C') then
      -- As many recordings as texts, and no text twice: every text gets one.
      select id into v_transcription from public.transcriptions
        where submission_id = v_id and position::text = coalesce(v_item ->> 'item_position', '1') and audio_file_id is null;
      if v_transcription is null then raise exception 'invalid_request'; end if;
    end if;

    v_audio_id := gen_random_uuid();
    insert into public.audio_files
      (id, submission_id, question_answer_id, storage_path, original_filename, mime_type, file_size_bytes, duration_seconds)
    values
      (v_audio_id, v_id, v_qa, v_id || '/' || v_audio_id || '.' || v_ext,
       nullif(left(v_item ->> 'original_filename', 200), ''), v_item ->> 'mime_type', v_size,
       case when v_item ->> 'duration_seconds' ~ '^\d{1,5}(\.\d+)?$'
            then nullif(round((v_item ->> 'duration_seconds')::numeric, 2), 0) end);
    if v_type in ('A', 'C') then
      update public.transcriptions set audio_file_id = v_audio_id where id = v_transcription;
    end if;
  end loop;
  if v_total > 0 and v_total + (
      select coalesce(sum(file_size_bytes), 0) from public.audio_files
      where created_at > now() - interval '1 day' and submission_id <> v_id
    ) > cfg.daily_upload_limit_mb::bigint * 1024 * 1024 then
    raise exception 'daily_limit';
  end if;

  -- Same text from the same person is refused; from someone else it is only
  -- flagged, because two people can rightly give the same answer.
  v_fingerprint := private.sha256(v_type || '|' || coalesce(v_topic, '') || '|' ||
                                  lower(regexp_replace(btrim(v_content), '\s+', ' ', 'g')));
  if v_type <> 'C' then
    select s.id, s.contributor_id = v_contributor into v_duplicate, v_same_person
      from public.submissions s
      where s.content_fingerprint = v_fingerprint and s.status in ('pending', 'approved')
      order by (s.contributor_id = v_contributor) desc, s.seq limit 1;
    if v_same_person then raise exception 'duplicate'; end if;
  end if;
  update public.submissions
    set content_fingerprint = v_fingerprint, possible_duplicate_of = v_duplicate,
        status = case when jsonb_array_length(v_audio) = 0 then 'pending'::public.submission_status else status end,
        submitted_at = case when jsonb_array_length(v_audio) = 0 then now() end
    where id = v_id;

  return private.submission_receipt(v_id);
end $$;

-- Counts only. B counts question-answer pairs; A and C count recordings.
create or replace function public.get_topic_progress() returns jsonb
language sql stable security definer set search_path = '' as $$
  with items as (
    select s.topic_id, s.task_type, s.status,
           case s.task_type
             when 'B' then (select count(*) from public.question_answers q where q.submission_id = s.id)
             else (select count(*) from public.transcriptions x where x.submission_id = s.id) end as n
    from public.submissions s
    where s.topic_id is not null and s.task_type <> 'T' and s.status not in ('uploading', 'withdrawn')
  ), counts as (
    select topic_id, task_type, sum(n) as received,
           coalesce(sum(n) filter (where status = 'pending'), 0) as pending,
           coalesce(sum(n) filter (where status = 'approved'), 0) as approved
    from items group by 1, 2
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'topic_id', topic_id, 'task_type', task_type, 'received', coalesce(c.received, 0),
    'pending', coalesce(c.pending, 0), 'approved', coalesce(c.approved, 0), 'target', t.target_count)), '[]')
  from counts c full join public.collection_targets t using (topic_id, task_type)
$$;
