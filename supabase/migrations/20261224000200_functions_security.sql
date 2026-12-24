-- Submission pipeline, review functions, row level security and storage rules.
--
-- Contributors never touch tables directly. They call begin_submission, upload
-- to the exact paths it returns, then call finalize_submission. Errors are
-- short codes (for example "consent_required") that the website translates.

-- ---------------------------------------------------------------- helpers

create function private.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admin_users where user_id = (select auth.uid()))
$$;

create function private.require_admin() returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then
    raise exception 'not_authorized' using errcode = '42501';
  end if;
end $$;

create function private.sha256(p text) returns text
language sql immutable set search_path = '' as $$
  select encode(extensions.digest(p, 'sha256'), 'hex')
$$;

-- Salted hash of the caller's network address. The address itself is not stored.
create function private.caller_hash() returns text
language sql stable security definer set search_path = '' as $$
  select encode(extensions.hmac(
    coalesce(h ->> 'cf-connecting-ip', split_part(h ->> 'x-forwarded-for', ',', 1), 'unknown'),
    (select value from private.secrets), 'sha256'), 'hex')
  from (select coalesce(nullif(current_setting('request.headers', true), ''), '{}')::jsonb as h) x
$$;

-- True when the call is within the limit. Counts the call.
create function private.within_rate(p_bucket text, p_key text, p_limit integer, p_window interval)
returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(p_bucket || p_key, 0));
  delete from private.rate_events where created_at < now() - interval '1 day';
  if (select count(*) from private.rate_events
      where bucket = p_bucket and key_hash = p_key and created_at > now() - p_window) >= p_limit then
    return false;
  end if;
  insert into private.rate_events (bucket, key_hash) values (p_bucket, p_key);
  return true;
end $$;

-- The withdrawal code is derived, so it can be shown again after a dropped
-- connection without ever being stored.
create function private.withdrawal_code(p_id uuid) returns text
language sql stable security definer set search_path = '' as $$
  select substr(c, 1, 4) || '-' || substr(c, 5, 4) || '-' || substr(c, 9, 4)
  from (select upper(encode(extensions.hmac(p_id::text, (select value from private.secrets), 'sha256'), 'hex')) as c) x
$$;

-- Trims the ends only. The contributor's wording is never altered.
create function private.clean_text(p text, p_field text, p_max integer, p_required boolean) returns text
language plpgsql immutable set search_path = '' as $$
declare
  v text := nullif(btrim(p, E' \t\r\n'), '');
begin
  if v is null then
    if p_required then raise exception 'text_required' using detail = p_field; end if;
    return null;
  end if;
  if length(regexp_replace(v, '\s', '', 'g')) < 2 then
    raise exception 'text_too_short' using detail = p_field;
  end if;
  if length(v) > p_max then raise exception 'text_too_long' using detail = p_field; end if;
  return v;
end $$;

create function private.extension_for(p_mime text) returns text
language sql immutable set search_path = '' as $$
  select case p_mime when 'audio/webm' then 'webm' when 'audio/mp4' then 'm4a' when 'audio/mpeg' then 'mp3'
                     when 'audio/wav' then 'wav' when 'audio/ogg' then 'ogg' end
$$;

create function private.check_script(p text) returns public.script_code
language plpgsql stable security definer set search_path = '' as $$
declare
  v text := coalesce(nullif(p, ''), 'arabic');
begin
  if v not in (select unnest(enabled_scripts)::text from public.app_settings) then
    raise exception 'invalid_script';
  end if;
  return v::public.script_code;
end $$;

create function private.check_language(p text) returns public.language_code
language plpgsql immutable set search_path = '' as $$
begin
  if p is null or p not in ('shi', 'ary', 'ar', 'fr', 'en') then
    raise exception 'invalid_language';
  end if;
  return p::public.language_code;
end $$;

-- ---------------------------------------------------------------- contributor API

create function private.submission_receipt(p_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'submission_id', s.id, 'record_code', s.record_code,
    'complete', s.status <> 'uploading',
    'withdrawal_code', case when s.status <> 'uploading' then private.withdrawal_code(s.id) end,
    'uploads', coalesce((
      select jsonb_agg(jsonb_build_object('path', a.storage_path, 'mime_type', a.mime_type)
                       order by coalesce(q.position, 0))
      from public.audio_files a left join public.question_answers q on q.id = a.question_answer_id
      where a.submission_id = s.id and s.status = 'uploading'), '[]'::jsonb))
  from public.submissions s where s.id = p_id
$$;

create function public.begin_submission(p jsonb) returns jsonb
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
  v_item jsonb;
  v_pos integer;
  v_qa uuid;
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
    if jsonb_array_length(v_audio) <> 1 then raise exception 'audio_required'; end if;
    v_item := coalesce(p -> 'transcription', '{}');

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
      (submission_id, kind, reading_passage_id, original_text, script, translation_text, translation_language)
    values
      (v_id, case v_type when 'A' then 'spoken' else 'reading_text' end, v_passage.id, v_text,
       case when v_passage.id is null then private.check_script(v_item ->> 'script') else v_passage.script end,
       v_translation,
       case when v_translation is not null then private.check_language(v_item ->> 'translation_language') end);
    v_content := v_text;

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

    v_audio_id := gen_random_uuid();
    insert into public.audio_files
      (id, submission_id, question_answer_id, storage_path, original_filename, mime_type, file_size_bytes, duration_seconds)
    values
      (v_audio_id, v_id, v_qa, v_id || '/' || v_audio_id || '.' || v_ext,
       nullif(left(v_item ->> 'original_filename', 200), ''), v_item ->> 'mime_type', v_size,
       case when v_item ->> 'duration_seconds' ~ '^\d{1,5}(\.\d+)?$'
            then nullif(round((v_item ->> 'duration_seconds')::numeric, 2), 0) end);
    if v_type in ('A', 'C') then
      update public.transcriptions set audio_file_id = v_audio_id where submission_id = v_id;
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

-- Called after the uploads. Reports success only if every file is in storage.
create function public.finalize_submission(p_submission_id uuid, p_contributor_key text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v public.submissions;
  a record;
begin
  select s.* into v from public.submissions s
    join public.contributors c on c.id = s.contributor_id
    where s.id = p_submission_id and c.key_hash = private.sha256(p_contributor_key)
    for update of s;
  if not found then raise exception 'not_found'; end if;

  if v.status = 'uploading' then
    for a in
      select f.id, f.file_size_bytes, f.mime_type, o.metadata
      from public.audio_files f
      left join storage.objects o on o.bucket_id = 'recordings' and o.name = f.storage_path
      where f.submission_id = v.id
    loop
      if a.metadata is null then raise exception 'audio_missing'; end if;
      if (a.metadata ->> 'size')::bigint is distinct from a.file_size_bytes
         or split_part(a.metadata ->> 'mimetype', ';', 1) is distinct from a.mime_type then
        raise exception 'audio_mismatch';
      end if;
    end loop;
    update public.audio_files set is_stored = true where submission_id = v.id;
    update public.submissions set status = 'pending', submitted_at = now() where id = v.id;
  end if;
  return private.submission_receipt(v.id);
end $$;

-- Removes text and audio at once and keeps only the record number, as the
-- catalog PDF prescribes (page 22, "withdrawn").
create function public.withdraw_submission(p_record_code text, p_withdrawal_code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v public.submissions;
begin
  if not private.within_rate('withdraw', private.caller_hash(), 20, interval '1 hour') then
    return jsonb_build_object('ok', false, 'error', 'rate_limited');
  end if;
  select * into v from public.submissions where record_code = upper(btrim(p_record_code)) for update;
  if not found or private.withdrawal_code(v.id) is distinct from upper(btrim(p_withdrawal_code)) then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;
  if v.status <> 'withdrawn' then
    insert into public.storage_deletion_queue (storage_path, reason)
      select storage_path, 'withdrawn' from public.audio_files where submission_id = v.id
      on conflict do nothing;
    delete from public.transcriptions where submission_id = v.id;
    delete from public.audio_files where submission_id = v.id;
    delete from public.question_answers where submission_id = v.id;
    delete from public.translation_pairs where submission_id = v.id;
    update public.reviews set review_note = null where submission_id = v.id;
    update public.submissions
      set status = 'withdrawn', contributor_id = null, dialect = null, notes = null,
          content_fingerprint = null, possible_duplicate_of = null,
          consent_public_release = false, consent_voice_synthesis = false
      where id = v.id;
  end if;
  return jsonb_build_object('ok', true, 'record_code', v.record_code);
end $$;

-- Counts only, so it is safe for the public catalog. B counts question-answer
-- pairs; A and C count recordings.
create function public.get_topic_progress() returns jsonb
language sql stable security definer set search_path = '' as $$
  with items as (
    select s.topic_id, s.task_type, s.status,
           case when s.task_type = 'B'
                then (select count(*) from public.question_answers q where q.submission_id = s.id) else 1 end as n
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

-- ---------------------------------------------------------------- administrator API

create function public.am_i_admin() returns boolean
language sql stable security definer set search_path = '' as $$ select private.is_admin() $$;

create function public.admin_stats() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return (
    with s as (select id, status, contributor_id from public.submissions where status <> 'uploading'),
    live as (select id from s where status <> 'withdrawn')
    select jsonb_build_object(
      'total', (select count(*) from live),
      'pending', (select count(*) from s where status = 'pending'),
      'approved', (select count(*) from s where status = 'approved'),
      'rejected', (select count(*) from s where status = 'rejected'),
      'needs_correction', (select count(*) from s where status = 'needs_correction'),
      'withdrawn', (select count(*) from s where status = 'withdrawn'),
      'audio', (select count(*) from public.audio_files where is_stored),
      'audio_bytes', (select coalesce(sum(file_size_bytes), 0) from public.audio_files where is_stored),
      'audio_seconds', (select coalesce(sum(duration_seconds), 0) from public.audio_files where is_stored),
      'question_answers', (select count(*) from public.question_answers q join live on live.id = q.submission_id),
      'translations', (select count(*) from public.translation_pairs t join live on live.id = t.submission_id),
      'contributors', (select count(distinct contributor_id) from s),
      'categories', (select count(*) from public.catalog_categories),
      'topics', (select count(*) from public.catalog_topics where is_active),
      'unfinished', (select count(*) from public.submissions
                     where status = 'uploading' and created_at < now() - interval '1 day'),
      'files_to_delete', (select count(*) from public.storage_deletion_queue)));
end $$;

-- Saves corrections beside the original text, and optionally a decision.
create function public.review_submission(
  p_submission_id uuid, p_decision text, p_note text, p_edits jsonb, p_expected_updated_at timestamptz
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v public.submissions;
  v_note text := nullif(btrim(p_note), '');
  e jsonb;
begin
  perform private.require_admin();
  select * into v from public.submissions where id = p_submission_id for update;
  if not found or v.status in ('uploading', 'withdrawn') then raise exception 'not_found'; end if;
  if v.updated_at is distinct from p_expected_updated_at then raise exception 'stale'; end if;
  if p_decision is not null and p_decision not in ('approved', 'rejected', 'needs_correction', 'pending') then
    raise exception 'invalid_request';
  end if;
  if p_decision in ('rejected', 'needs_correction') and v_note is null then raise exception 'note_required'; end if;

  for e in select value from jsonb_array_elements(coalesce(p_edits -> 'transcriptions', '[]')) loop
    update public.transcriptions t set
      reviewed_text = nullif(private.clean_text(e ->> 'text', 'transcription', 10000, true), t.original_text),
      reviewed_translation_text = case when t.translation_text is not null
        then nullif(private.clean_text(e ->> 'translation_text', 'translation', 10000, t.translation_text is not null), t.translation_text) end,
      check_state = (e ->> 'check_state')::public.check_state, reviewed_at = now()
    where t.id = (e ->> 'id')::uuid and t.submission_id = v.id;
  end loop;
  for e in select value from jsonb_array_elements(coalesce(p_edits -> 'question_answers', '[]')) loop
    update public.question_answers q set
      reviewed_question_text = nullif(private.clean_text(e ->> 'question_text', 'question', 5000, true), q.question_text),
      reviewed_answer_text = nullif(private.clean_text(e ->> 'answer_text', 'answer', 10000, true), q.answer_text),
      reviewed_alternative_answer = case when q.alternative_answer is not null
        then nullif(private.clean_text(e ->> 'alternative_answer', 'alternative', 10000, q.alternative_answer is not null), q.alternative_answer) end,
      check_state = (e ->> 'check_state')::public.check_state, reviewed_at = now()
    where q.id = (e ->> 'id')::uuid and q.submission_id = v.id;
  end loop;
  for e in select value from jsonb_array_elements(coalesce(p_edits -> 'translation_pairs', '[]')) loop
    update public.translation_pairs t set
      reviewed_source_text = nullif(private.clean_text(e ->> 'source_text', 'source', 5000, true), t.source_text),
      reviewed_target_text = nullif(private.clean_text(e ->> 'target_text', 'target', 5000, true), t.target_text),
      check_state = (e ->> 'check_state')::public.check_state, reviewed_at = now()
    where t.id = (e ->> 'id')::uuid and t.submission_id = v.id;
  end loop;
  for e in select value from jsonb_array_elements(coalesce(p_edits -> 'audio_files', '[]')) loop
    update public.audio_files a set
      check_state = (e ->> 'check_state')::public.check_state, reviewed_at = now()
    where a.id = (e ->> 'id')::uuid and a.submission_id = v.id;
  end loop;

  update public.submissions
    set status = coalesce(p_decision::public.submission_status, status), updated_at = now()
    where id = v.id;
  insert into public.reviews (submission_id, admin_user_id, decision, review_note)
    values (v.id, (select auth.uid()), coalesce(p_decision, 'edited'), v_note);
end $$;

create function public.delete_submission(p_submission_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin();
  insert into public.storage_deletion_queue (storage_path, reason)
    select storage_path, 'deleted by administrator' from public.audio_files where submission_id = p_submission_id
    on conflict do nothing;
  delete from public.submissions where id = p_submission_id;
  if not found then raise exception 'not_found'; end if;
end $$;

-- Uploads that were started and never completed, older than a day.
create function public.queue_unfinished_uploads() returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin();
  with old as (
    select id from public.submissions
    where status = 'uploading' and created_at < now() - interval '1 day'
  )
  insert into public.storage_deletion_queue (storage_path, reason)
    select a.storage_path, 'unfinished upload' from public.audio_files a join old on old.id = a.submission_id
    on conflict do nothing;
  delete from public.submissions where status = 'uploading' and created_at < now() - interval '1 day';
end $$;

-- Clears queue rows whose file is really gone. Returns how many remain.
create function public.confirm_files_deleted() returns integer
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin();
  delete from public.storage_deletion_queue q
    where not exists (select 1 from storage.objects o where o.bucket_id = 'recordings' and o.name = q.storage_path);
  return (select count(*) from public.storage_deletion_queue);
end $$;

create function public.set_targets(p_topic_ids text[], p_task_types public.task_type[], p_target integer) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  n integer;
begin
  perform private.require_admin();
  if p_target is null then
    delete from public.collection_targets where topic_id = any (p_topic_ids) and task_type = any (p_task_types);
  else
    insert into public.collection_targets (topic_id, task_type, target_count)
      select t.topic_id, k, p_target
      from public.catalog_topics t cross join unnest(p_task_types) k
      where t.topic_id = any (p_topic_ids) and private.topic_supports(t.topic_id, k)
    on conflict (topic_id, task_type) do update set target_count = excluded.target_count;
  end if;
  get diagnostics n = row_count;
  return n;
end $$;

-- One row per submission for the review table and for exports. Runs with the
-- caller's rights, so row level security still applies.
create view public.submission_list with (security_invoker = true) as
select s.id, s.seq, s.record_code, s.topic_id, t.category_id, t.title_ar as topic_title,
       c.name_ar as category_name_ar, c.name_en as category_name_en,
       s.task_type, s.status, s.language, s.dialect, p.anonymous_code as contributor_code,
       s.consent_public_release, s.consent_voice_synthesis,
       s.possible_duplicate_of is not null as possible_duplicate,
       s.submitted_at, s.updated_at,
       not exists (
         select 1 from public.transcriptions x where x.submission_id = s.id and not x.is_verified
         union all select 1 from public.question_answers x where x.submission_id = s.id and not x.is_verified
         union all select 1 from public.translation_pairs x where x.submission_id = s.id and not x.is_verified
         union all select 1 from public.audio_files x where x.submission_id = s.id and not x.is_verified
       ) and s.status <> 'withdrawn' as fully_verified,
       concat_ws(' ', s.record_code, s.topic_id, p.anonymous_code, t.title_ar, c.name_ar, c.name_en, s.dialect) as search
from public.submissions s
left join public.catalog_topics t on t.topic_id = s.topic_id
left join public.catalog_categories c on c.id = t.category_id
left join public.contributors p on p.id = s.contributor_id
where s.status <> 'uploading';

-- Full records for export, in pages. Approved only unless a status is named.
create function public.export_records(p_filters jsonb, p_after bigint, p_limit integer) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return (
    with picked as (
      select l.*, s.notes, s.consent_version, s.consented_at from public.submission_list l
      join public.submissions s on s.id = l.id
      where l.seq > coalesce(p_after, 0) and l.status <> 'withdrawn'
        and l.status::text = any (coalesce(
          (select array_agg(v) from jsonb_array_elements_text(p_filters -> 'statuses') v), array['approved']))
        and (p_filters ->> 'category_id' is null or l.category_id = p_filters ->> 'category_id')
        and (p_filters ->> 'topic_id' is null or l.topic_id = p_filters ->> 'topic_id')
        and (p_filters ->> 'task_type' is null or l.task_type::text = p_filters ->> 'task_type')
        and (p_filters ->> 'dialect' is null or strpos(lower(l.dialect), lower(p_filters ->> 'dialect')) > 0)
        and (p_filters ->> 'from' is null or l.submitted_at >= (p_filters ->> 'from')::timestamptz)
        and (p_filters ->> 'to' is null or l.submitted_at < (p_filters ->> 'to')::timestamptz)
        and (p_filters ->> 'verified' is null or l.fully_verified = (p_filters ->> 'verified')::boolean)
        and (p_filters ->> 'public_release' is null or l.consent_public_release)
        and (p_filters ->> 'voice_synthesis' is null or l.consent_voice_synthesis)
      order by l.seq limit least(greatest(p_limit, 1), 500)
    )
    select coalesce(jsonb_agg(to_jsonb(k) - 'search' || jsonb_build_object(
      'audio_files', (select coalesce(jsonb_agg(to_jsonb(a) order by a.created_at), '[]')
                      from public.audio_files a where a.submission_id = k.id and a.is_stored),
      'transcriptions', (select coalesce(jsonb_agg(to_jsonb(x)), '[]')
                         from public.transcriptions x where x.submission_id = k.id),
      'question_answers', (select coalesce(jsonb_agg(to_jsonb(q) order by q.position), '[]')
                           from public.question_answers q where q.submission_id = k.id),
      'translation_pairs', (select coalesce(jsonb_agg(to_jsonb(x) order by x.position), '[]')
                            from public.translation_pairs x where x.submission_id = k.id),
      'last_reviewed_at', (select max(r.created_at) from public.reviews r where r.submission_id = k.id)
    ) order by k.seq), '[]') from picked k);
end $$;

-- ---------------------------------------------------------------- row level security

alter table public.catalog_categories enable row level security;
alter table public.catalog_topics enable row level security;
alter table public.reading_passages enable row level security;
alter table public.collection_targets enable row level security;
alter table public.app_settings enable row level security;
alter table public.admin_users enable row level security;
alter table public.contributors enable row level security;
alter table public.submissions enable row level security;
alter table public.question_answers enable row level security;
alter table public.audio_files enable row level security;
alter table public.transcriptions enable row level security;
alter table public.translation_pairs enable row level security;
alter table public.reviews enable row level security;
alter table public.storage_deletion_queue enable row level security;

-- Start from nothing, then grant only what each role needs.
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke all on all functions in schema public from public, anon, authenticated;
revoke all on all functions in schema private from public, anon, authenticated;

grant usage on schema public to anon, authenticated;

grant select on public.catalog_categories, public.catalog_topics, public.reading_passages, public.app_settings
  to anon, authenticated;
create policy "catalog is public" on public.catalog_categories for select to anon, authenticated using (true);
create policy "topics are public" on public.catalog_topics for select to anon, authenticated using (true);
create policy "settings are public" on public.app_settings for select to anon, authenticated using (true);
create policy "active passages are public" on public.reading_passages for select to anon using (is_active);
create policy "admins read all passages" on public.reading_passages for select to authenticated
  using (is_active or (select private.is_admin()));

-- Settings, passages and topic visibility are edited directly by administrators.
grant update (submissions_open, enabled_scripts, region_suggestions, allow_own_reading_text, contact_info,
              max_recording_seconds, daily_upload_limit_mb) on public.app_settings to authenticated;
create policy "admins edit settings" on public.app_settings for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));
grant insert (topic_id, text, script), update (text, script, is_active), delete on public.reading_passages to authenticated;
create policy "admins add passages" on public.reading_passages for insert to authenticated
  with check ((select private.is_admin()));
create policy "admins edit passages" on public.reading_passages for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));
create policy "admins delete passages" on public.reading_passages for delete to authenticated
  using ((select private.is_admin()));

-- Everything else is read-only for administrators and invisible to others.
-- Changes go through the functions above, which record who did what.
grant select on public.collection_targets, public.admin_users, public.submissions, public.question_answers,
  public.audio_files, public.transcriptions, public.translation_pairs, public.reviews,
  public.storage_deletion_queue, public.submission_list to authenticated;
grant select (id, anonymous_code, created_at) on public.contributors to authenticated;

do $$
declare t text;
begin
  foreach t in array array['collection_targets', 'admin_users', 'contributors', 'submissions', 'question_answers',
    'audio_files', 'transcriptions', 'translation_pairs', 'reviews', 'storage_deletion_queue'] loop
    execute format('create policy "admins read" on public.%I for select to authenticated using ((select private.is_admin()))', t);
  end loop;
end $$;

grant execute on function public.begin_submission(jsonb), public.finalize_submission(uuid, text),
  public.withdraw_submission(text, text), public.get_topic_progress() to anon, authenticated;
grant execute on function public.am_i_admin(), public.admin_stats(),
  public.review_submission(uuid, text, text, jsonb, timestamptz), public.delete_submission(uuid),
  public.queue_unfinished_uploads(), public.confirm_files_deleted(),
  public.set_targets(text[], public.task_type[], integer),
  public.export_records(jsonb, bigint, integer) to authenticated;

-- ---------------------------------------------------------------- storage

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('recordings', 'recordings', false, 25 * 1024 * 1024,
        array['audio/webm', 'audio/mp4', 'audio/mpeg', 'audio/wav', 'audio/ogg'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- A file may be uploaded only to a path that begin_submission has just issued.
create function private.may_upload(p_path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.audio_files a join public.submissions s on s.id = a.submission_id
    where a.storage_path = p_path and not a.is_stored
      and s.status = 'uploading' and s.created_at > now() - interval '6 hours')
$$;

grant usage on schema private to anon, authenticated;
grant execute on function private.may_upload(text) to anon, authenticated;
grant execute on function private.is_admin() to anon, authenticated;
-- Needed by the triggers and checks that run as the administrator.
grant execute on function private.topic_supports(text, public.task_type), private.check_passage_topic(),
  private.touch_updated_at() to authenticated;

create policy "recordings: upload to an issued path" on storage.objects for insert to anon, authenticated
  with check (bucket_id = 'recordings' and private.may_upload(name));
create policy "recordings: admins read" on storage.objects for select to authenticated
  using (bucket_id = 'recordings' and (select private.is_admin()));
create policy "recordings: admins delete" on storage.objects for delete to authenticated
  using (bucket_id = 'recordings' and (select private.is_admin()));
