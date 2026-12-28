import { beforeAll, describe, expect, it } from 'vitest'
import catalog from '../../catalog/catalog.json'
import { CONSENT_VERSION } from '../../src/lib/consent'
import { anon, service, sql, user } from '../local-stack'

const bytes = (n = 4000) => new Uint8Array(n).fill(7)
const newKey = () => crypto.randomUUID() + crypto.randomUUID()
const consent = { research: true, adult_or_guardian: true, public_release: false, voice_synthesis: false, version: CONSENT_VERSION }
const text = () => `أزول ${crypto.randomUUID()}`

function speech(over: Record<string, unknown> = {}) {
  return {
    client_request_id: crypto.randomUUID(), contributor_key: newKey(), topic_id: '04.02', task_type: 'A', consent,
    transcription: { text: text(), script: 'arabic' },
    audio: [{ mime_type: 'audio/webm', size_bytes: 4000, duration_seconds: 3.2 }], ...over,
  }
}
function qa(over: Record<string, unknown> = {}) {
  return {
    client_request_id: crypto.randomUUID(), contributor_key: newKey(), topic_id: '27.01', task_type: 'B', consent,
    question_answers: [{ question_text: `شنو هو أملو؟ ${crypto.randomUUID()}`, question_language: 'ary', answer_text: text() }], ...over,
  }
}
const begin = async (p: object, c = anon()) => c.rpc('begin_submission', { p })
const upload = (path: string, body = bytes(), type = 'audio/webm', c = anon()) =>
  c.storage.from('recordings').upload(path, body, { contentType: type })

async function completeSpeech(over = {}) {
  const p = speech(over)
  const { data, error } = await begin(p)
  if (error) throw error
  const up = await upload(data.uploads[0].path)
  if (up.error) throw up.error
  const done = await anon().rpc('finalize_submission', { p_submission_id: data.submission_id, p_contributor_key: p.contributor_key })
  if (done.error) throw done.error
  return { ...done.data, path: data.uploads[0].path as string, payload: p }
}

let admin: Awaited<ReturnType<typeof user>>
let outsider: Awaited<ReturnType<typeof user>>
beforeAll(async () => {
  sql('delete from private.rate_events')
  ;[admin, outsider] = await Promise.all([user('admin', true), user('outsider', false)])
})

const review = async (id: string, decision: string | null, note: string | null, edits: object = {}) => {
  const { data } = await admin.from('submissions').select('updated_at').eq('id', id).single()
  return admin.rpc('review_submission', {
    p_submission_id: id, p_decision: decision, p_note: note, p_edits: edits, p_expected_updated_at: data!.updated_at,
  })
}

describe('catalog', () => {
  it('holds exactly the extracted PDF catalog', async () => {
    const [c, t] = await Promise.all([
      anon().from('catalog_categories').select('*').order('sort_order'),
      anon().from('catalog_topics').select('*').order('sort_order'),
    ])
    expect(c.data).toHaveLength(30)
    expect(t.data).toHaveLength(334)
    expect(t.data!.map((x) => [x.topic_id, x.category_id, x.title_ar, x.supports_a, x.supports_b, x.supports_c])).toEqual(
      catalog.topics.map((x) => [x.topic_id, x.category_id, x.topic_title_ar, x.supports_a, x.supports_b, x.supports_c]))
    expect(c.data!.map((x) => [x.id, x.name_ar, x.opening_question_ar])).toEqual(
      catalog.categories.map((x) => [x.category_id, x.category_name_ar, x.opening_question_ar]))
    expect(typeof t.data![0].topic_id).toBe('string')
  })
})

describe('sending contributions', () => {
  it('stores speech only after the file has arrived', async () => {
    const p = speech()
    const { data } = await begin(p)
    expect(data.complete).toBe(false)
    expect(data.withdrawal_code).toBeNull()
    const early = await anon().rpc('finalize_submission', { p_submission_id: data.submission_id, p_contributor_key: p.contributor_key })
    expect(early.error?.message).toBe('audio_missing')
    expect(sql(`select status from submissions where id = '${data.submission_id}'`)).toBe('uploading')
    expect((await upload(data.uploads[0].path)).error).toBeNull()
    const done = await anon().rpc('finalize_submission', { p_submission_id: data.submission_id, p_contributor_key: p.contributor_key })
    expect(done.data).toMatchObject({ complete: true, record_code: expect.stringMatching(/^TCH-\d{6}$/), withdrawal_code: expect.stringMatching(/^[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}$/) })
    expect(sql(`select status || '|' || (select original_text from transcriptions where submission_id = s.id) from submissions s where id = '${data.submission_id}'`)).toBe(`pending|${p.transcription.text}`)
  })

  it('refuses a file whose size differs from what was declared', async () => {
    const p = speech()
    const { data } = await begin(p)
    await upload(data.uploads[0].path, bytes(5000))
    const done = await anon().rpc('finalize_submission', { p_submission_id: data.submission_id, p_contributor_key: p.contributor_key })
    expect(done.error?.message).toBe('audio_mismatch')
  })

  it('does not let someone else finish a submission', async () => {
    const { data } = await begin(speech())
    await upload(data.uploads[0].path)
    const done = await anon().rpc('finalize_submission', { p_submission_id: data.submission_id, p_contributor_key: newKey() })
    expect(done.error?.message).toBe('not_found')
  })

  it('stores several question-answer pairs, one with audio', async () => {
    const p = qa({
      question_answers: [
        { question_text: 'Comment prépare-t-on l’amlou ?', question_language: 'fr', answer_text: text(), alternative_answer: 'نغد غيكد', context: 'سوس' },
        { question_text: 'How do you make amlou?', question_language: 'en', answer_text: text() }],
      audio: [{ mime_type: 'audio/mp4', size_bytes: 4000, question_position: 2 }],
    })
    const { data, error } = await begin(p)
    expect(error).toBeNull()
    await upload(data.uploads[0].path, bytes(), 'audio/mp4')
    await anon().rpc('finalize_submission', { p_submission_id: data.submission_id, p_contributor_key: p.contributor_key })
    expect(sql(`select string_agg(q.question_language || ':' || (a.id is not null), ',' order by position) from question_answers q left join audio_files a on a.question_answer_id = q.id where q.submission_id = '${data.submission_id}'`)).toBe('fr:false,en:true')
  })

  it('stores several recordings, each linked to its own text', async () => {
    const row = async () => (await anon().rpc('get_topic_progress')).data.find((r: any) => r.topic_id === '06.03' && r.task_type === 'A')?.received ?? 0
    const before = await row()
    const texts = [text(), text(), text()]
    const p = speech({
      topic_id: '06.03', transcription: undefined, transcriptions: [{ text: texts[0] }, { text: texts[1], translation_text: 'Bonjour', translation_language: 'fr' }, { text: texts[2] }],
      // Sent out of order on purpose: the position decides, not the order.
      audio: [3, 1, 2].map((n) => ({ mime_type: 'audio/webm', size_bytes: 4000 + n, item_position: n })),
    })
    const { data, error } = await begin(p)
    expect(error).toBeNull()
    expect(data.uploads).toHaveLength(3)
    const finish = () => anon().rpc('finalize_submission', { p_submission_id: data.submission_id, p_contributor_key: p.contributor_key })
    // The upload list follows the order of the texts.
    for (const n of [1, 2]) expect((await upload(data.uploads[n - 1].path, bytes(4000 + n))).error).toBeNull()
    expect((await finish()).error?.message).toBe('audio_missing')
    expect((await upload(data.uploads[2].path, bytes(4003))).error).toBeNull()
    expect((await finish()).data).toMatchObject({ complete: true })
    expect(sql(`select string_agg(concat_ws(':', t.position, t.original_text, a.file_size_bytes, t.translation_language), ',' order by t.position) from transcriptions t join audio_files a on a.id = t.audio_file_id where t.submission_id = '${data.submission_id}'`))
      .toBe(`1:${texts[0]}:4001,2:${texts[1]}:4002:fr,3:${texts[2]}:4003`)
    expect(await row()).toBe(before + 3)
  })

  it.each([
    ['fewer recordings than texts', [1], 2, 'audio_required'], ['more recordings than texts', [1, 2], 1, 'audio_required'],
    ['two recordings for one text', [1, 1], 2, 'invalid_request'], ['a recording for a text that does not exist', [1, 3], 2, 'invalid_request'],
    ['more than 20', Array.from({ length: 21 }, (_, i) => i + 1), 21, 'text_required'], ['none', [], 0, 'text_required'],
  ])('refuses several recordings with %s', async (_name, positions, texts, code) => {
    const r = await begin(speech({ transcriptions: Array.from({ length: texts }, () => ({ text: text() })), audio: positions.map((n) => ({ mime_type: 'audio/webm', size_bytes: 4000, item_position: n })) }))
    expect(r.error?.message).toBe(code)
  })

  it('stores reading text with its recording', async () => {
    const done = await completeSpeech({ task_type: 'C' })
    expect(sql(`select kind || '|' || original_text || '|' || (audio_file_id is not null) from transcriptions where submission_id = '${done.submission_id}'`))
      .toBe(`reading_text|${done.payload.transcription.text}|true`)
  })

  it('stores translations without a topic and keeps Latin text as it is', async () => {
    const target = `Comment ça va ? ${crypto.randomUUID()}`
    const { data, error } = await begin({ ...qa(), topic_id: null, task_type: 'T', translations: [{ source_text: 'مانيك أتگيت؟', source_language: 'shi', target_text: target, target_language: 'fr' }] })
    expect(error).toBeNull()
    expect(sql(`select target_text from translation_pairs where submission_id = '${data.submission_id}'`)).toBe(target)
  })

  it('returns the first result when the same request is repeated', async () => {
    const p = qa()
    const [a, b] = [await begin(p), await begin(p)]
    expect(b.data).toEqual(a.data)
    expect(sql(`select count(*) from submissions where client_request_id = '${p.client_request_id}'`)).toBe('1')
  })

  it('refuses the same text twice from one person, flags it from another', async () => {
    const p = qa()
    await begin(p)
    expect((await begin({ ...p, client_request_id: crypto.randomUUID() })).error?.message).toBe('duplicate')
    const other = await begin({ ...p, client_request_id: crypto.randomUUID(), contributor_key: newKey() })
    expect(other.error).toBeNull()
    expect(sql(`select possible_duplicate_of is not null from submissions where id = '${other.data.submission_id}'`)).toBe('t')
  })

  it.each([
    ['no research consent', { consent: { ...consent, research: false } }, 'consent_required'],
    ['consent as text', { consent: { ...consent, research: 'true' } }, 'consent_required'],
    ['no age or guardian confirmation', { consent: { ...consent, adult_or_guardian: false } }, 'consent_required'],
    ['old consent text', { consent: { ...consent, version: '2020-01-01' } }, 'consent_outdated'],
    ['unknown topic', { topic_id: '99.99' }, 'invalid_topic'],
    ['number instead of an ID', { topic_id: 4.02 }, 'invalid_topic'],
    ['no topic', { topic_id: null }, 'invalid_topic'],
    ['unknown type', { task_type: 'Z' }, 'invalid_type'],
    ['no audio', { audio: [] }, 'audio_required'],
    ['wrong audio type', { audio: [{ mime_type: 'video/mp4', size_bytes: 4000 }] }, 'audio_type'],
    ['oversized audio', { audio: [{ mime_type: 'audio/wav', size_bytes: 26214401 }] }, 'audio_too_large'],
    ['no transcription', { transcription: { text: '   ' } }, 'text_required'],
    ['one letter', { transcription: { text: 'أ' } }, 'text_too_short'],
    ['script not enabled', { transcription: { text: 'azul fellak', script: 'latin' } }, 'invalid_script'],
  ])('refuses: %s', async (_name, over, code) => {
    const p = speech(over)
    expect((await begin(p)).error?.message).toBe(code)
    expect(sql(`select count(*) from submissions where client_request_id = '${p.client_request_id}'`)).toBe('0')
  })

  it('refuses a type the topic does not support', async () => {
    sql(`update catalog_topics set supports_b = false where topic_id = '30.10'`)
    try {
      expect((await begin(qa({ topic_id: '30.10' }))).error?.message).toBe('type_not_supported')
    } finally {
      sql(`update catalog_topics set supports_b = true where topic_id = '30.10'`)
    }
  })

  it('limits how much one person can send', async () => {
    const contributor_key = newKey()
    const results = await Promise.all(Array.from({ length: 65 }, () => begin(qa({ contributor_key }))))
    expect(results.filter((r) => r.error?.message === 'rate_limited')).toHaveLength(5)
    sql('delete from private.rate_events')
  })
})

describe('storage rules', () => {
  it('rejects uploads to paths that were not issued', async () => {
    for (const path of ['evil.webm', `${crypto.randomUUID()}/${crypto.randomUUID()}.webm`, '../x.webm']) {
      expect((await upload(path)).error).not.toBeNull()
    }
  })
  it('rejects wrong types and oversized files on an issued path', async () => {
    const { data } = await begin(speech())
    const path = data.uploads[0].path
    expect((await upload(path, bytes(), 'text/html')).error).not.toBeNull()
    expect((await upload(path, new Uint8Array(26 * 1024 * 1024))).error).not.toBeNull()
  })
  it('does not let anyone overwrite, list or read recordings', async () => {
    const { path } = await completeSpeech()
    for (const c of [anon(), outsider]) {
      const box = c.storage.from('recordings')
      expect((await box.upload(path, bytes(), { contentType: 'audio/webm', upsert: true })).error).not.toBeNull()
      expect((await box.list(path.split('/')[0])).data ?? []).toHaveLength(0)
      expect((await box.download(path)).error).not.toBeNull()
      expect((await box.createSignedUrl(path, 60)).error).not.toBeNull()
      await box.remove([path])
    }
    expect((await fetch(anon().storage.from('recordings').getPublicUrl(path).data.publicUrl)).ok).toBe(false)
    const signed = await admin.storage.from('recordings').createSignedUrl(path, 60)
    const res = await fetch(signed.data!.signedUrl)
    expect((await res.arrayBuffer()).byteLength).toBe(4000)
  })
})

describe('access control', () => {
  const tables = ['submissions', 'submission_list', 'contributors', 'question_answers', 'audio_files', 'transcriptions',
    'translation_pairs', 'reviews', 'admin_users', 'collection_targets', 'storage_deletion_queue']
  it('hides private tables from visitors and from signed-in users who are not administrators', async () => {
    await begin(qa())
    for (const c of [anon(), outsider]) {
      for (const t of tables) {
        const r = await c.from(t).select(t === 'contributors' ? 'id' : '*').limit(1)
        expect(r.data ?? [], t).toHaveLength(0)
      }
    }
  })
  it('refuses direct writes, even by an administrator', async () => {
    const { data } = await begin(qa())
    for (const c of [anon(), outsider, admin]) {
      expect((await c.from('submissions').update({ status: 'approved' }).eq('id', data.submission_id)).error).not.toBeNull()
      expect((await c.from('admin_users').insert({ user_id: crypto.randomUUID() })).error).not.toBeNull()
      expect((await c.from('catalog_topics').update({ title_ar: 'x' }).eq('topic_id', '01.01')).error).not.toBeNull()
    }
    expect(sql(`select status from submissions where id = '${data.submission_id}'`)).toBe('pending')
  })
  it('refuses administrator functions and settings to others', async () => {
    const id = crypto.randomUUID()
    const calls: [string, object][] = [
      ['admin_stats', {}], ['delete_submission', { p_submission_id: id }], ['queue_unfinished_uploads', {}],
      ['confirm_files_deleted', {}], ['set_targets', { p_topic_ids: ['01.01'], p_task_types: ['A'], p_target: 5 }],
      ['export_records', { p_filters: {}, p_after: 0, p_limit: 10 }],
      ['review_submission', { p_submission_id: id, p_decision: 'approved', p_note: null, p_edits: {}, p_expected_updated_at: new Date().toISOString() }]]
    for (const c of [anon(), outsider]) {
      for (const [fn, args] of calls) expect((await c.rpc(fn, args)).error?.code, fn).toBe('42501')
      await c.from('app_settings').update({ submissions_open: false }).eq('id', true)
      expect((await c.from('reading_passages').insert({ topic_id: '01.01', text: 'azul' })).error).not.toBeNull()
    }
    expect(sql('select submissions_open from app_settings')).toBe('t')
  })
  it('has no public sign-up', async () => {
    const r = await anon().auth.signUp({ email: `x-${id()}@example.test`, password: 'a-long-password-123' })
    expect(r.error).not.toBeNull()
  })
  const id = () => crypto.randomUUID().slice(0, 8)
  it('protects every table with row level security', () => {
    expect(sql(`select count(*) from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity`)).toBe('0')
  })
})

describe('review, progress, export', () => {
  it('keeps the original text when a correction is saved, and records the reviewer', async () => {
    const s = await completeSpeech()
    const { data: t } = await admin.from('transcriptions').select('id').eq('submission_id', s.submission_id).single()
    const edits = { transcriptions: [{ id: t!.id, text: 'نص مصحح', check_state: 'verified' }] }
    expect((await review(s.submission_id, 'approved', 'ok', edits)).error).toBeNull()
    const { data } = await admin.from('submissions').select('status, transcriptions(original_text, reviewed_text, is_verified), reviews(decision, review_note, admin_user_id)').eq('id', s.submission_id).single()
    const { data: me } = await admin.auth.getUser()
    expect(data).toEqual({ status: 'approved',
      transcriptions: [{ original_text: s.payload.transcription.text, reviewed_text: 'نص مصحح', is_verified: true }],
      reviews: [{ decision: 'approved', review_note: 'ok', admin_user_id: me.user!.id }] })
  })
  it('needs a reason to reject, and refuses a stale review', async () => {
    const { data: s } = await begin(qa())
    expect((await review(s.submission_id, 'rejected', ' ')).error?.message).toBe('note_required')
    expect((await review(s.submission_id, 'rejected', 'reason')).error).toBeNull()
    const stale = await admin.rpc('review_submission', { p_submission_id: s.submission_id, p_decision: 'approved', p_note: null, p_edits: {}, p_expected_updated_at: '2020-01-01' })
    expect(stale.error?.message).toBe('stale')
  })
  it('counts progress from real records', async () => {
    const row = async () => (await anon().rpc('get_topic_progress')).data.find((r: any) => r.topic_id === '19.07' && r.task_type === 'B')
      ?? { received: 0, pending: 0, approved: 0, target: null }
    const before = await row()
    const pair = () => ({ question_text: text(), question_language: 'ar', answer_text: text() })
    const { data: s } = await begin(qa({ topic_id: '19.07', question_answers: [pair(), pair()] }))
    expect((await admin.rpc('set_targets', { p_topic_ids: ['19.07'], p_task_types: ['B'], p_target: 12 })).data).toBe(1)
    expect(await row()).toMatchObject({ received: before.received + 2, pending: before.pending + 2, approved: before.approved, target: 12 })
    await review(s.submission_id, 'approved', null)
    expect(await row()).toMatchObject({ pending: before.pending, approved: before.approved + 2 })
    const stats = (await admin.rpc('admin_stats')).data
    expect(stats).toMatchObject({ categories: 30, topics: 334 })
    expect(String(stats.approved)).toBe(sql(`select count(*) from submissions where status = 'approved'`))
  })
  it('exports only approved records unless told otherwise', async () => {
    const [a, b] = [(await begin(qa({ topic_id: '19.08' }))).data, (await begin(qa({ topic_id: '19.08' }))).data]
    await review(a.submission_id, 'approved', null)
    const codes = async (f: object) => (await admin.rpc('export_records', { p_filters: { topic_id: '19.08', ...f }, p_after: 0, p_limit: 500 })).data.map((r: any) => r.record_code)
    expect(await codes({})).toContain(a.record_code)
    expect(await codes({})).not.toContain(b.record_code)
    expect(await codes({ statuses: ['pending'] })).toContain(b.record_code)
    expect(await codes({ voice_synthesis: true })).toEqual([])
    expect(await codes({ verified: true })).toEqual([])
  })
})

describe('withdrawal and deletion', () => {
  it('needs the right code, then removes text and audio and keeps only the number', async () => {
    const s = await completeSpeech()
    const wrong = await anon().rpc('withdraw_submission', { p_record_code: s.record_code, p_withdrawal_code: 'AAAA-AAAA-AAAA' })
    expect(wrong.data).toEqual({ ok: false, error: 'not_found' })
    const ok = await anon().rpc('withdraw_submission', { p_record_code: s.record_code, p_withdrawal_code: s.withdrawal_code.toLowerCase() })
    expect(ok.data.ok).toBe(true)
    expect(sql(`select concat(status, contributor_id is null, (select count(*) from transcriptions where submission_id = s.id), (select count(*) from audio_files where submission_id = s.id)) from submissions s where id = '${s.submission_id}'`)).toBe('withdrawnt00')
    const { data: queue } = await admin.from('storage_deletion_queue').select('storage_path')
    expect(queue!.map((q) => q.storage_path)).toContain(s.path)
    await admin.rpc('confirm_files_deleted')
    expect(sql(`select count(*) from storage_deletion_queue where storage_path = '${s.path}'`)).toBe('1') // file still there
    expect((await admin.storage.from('recordings').remove([s.path])).error).toBeNull()
    await admin.rpc('confirm_files_deleted')
    expect(sql(`select count(*) from storage_deletion_queue where storage_path = '${s.path}'`)).toBe('0')
    expect((await service().storage.from('recordings').download(s.path)).error).not.toBeNull()
  })
  it('lets an administrator delete a record and clears unfinished uploads', async () => {
    const s = await completeSpeech()
    expect((await admin.rpc('delete_submission', { p_submission_id: s.submission_id })).error).toBeNull()
    const { data } = await begin(speech())
    sql(`update submissions set created_at = now() - interval '2 days' where id = '${data.submission_id}'`)
    expect((await upload(data.uploads[0].path)).error).not.toBeNull()
    await admin.rpc('queue_unfinished_uploads')
    expect(sql(`select count(*) from submissions where id in ('${s.submission_id}', '${data.submission_id}')`)).toBe('0')
  })
})
