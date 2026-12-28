import { describe, expect, it } from 'vitest'
import { sniffAudio } from '../../src/lib/audio'
import { searchForm } from '../../src/lib/catalog'
import { validateDraft } from '../../src/lib/draft'
import { audioName, audioParts, audioRows, qaRows, textRows, toCsv, toJsonl } from '../../src/lib/export'
import { strings } from '../../src/lib/strings'
import { errorKey } from '../../src/lib/submit'
import { youtubeId } from '../../src/lib/youtube'
import type { ExportRecord } from '../../src/lib/types'

const bytes = (...x: (number | string)[]) => new Uint8Array([...x.flatMap((v) => (typeof v === 'string' ? [...v].map((c) => c.charCodeAt(0)) : [v])), ...Array(16).fill(0)])
const audio = (id: string, over = {}) => ({ id, question_answer_id: null, storage_path: `secret/${id}`, original_filename: null, mime_type: 'audio/webm', file_size_bytes: 100, duration_seconds: 2, check_state: 'verified' as const, is_verified: true, ...over })
const record = (over: Partial<ExportRecord> = {}): ExportRecord => ({
  id: 'x', seq: 123, record_code: 'TCH-000123', topic_id: '04.02', category_id: '04', topic_title: 'تحضير أملو', category_name_ar: null, category_name_en: null,
  task_type: 'A', status: 'approved', dialect: null, contributor_code: 'P0042', consent_public_release: false, consent_voice_synthesis: false, possible_duplicate: false,
  submitted_at: '2026-12-24', updated_at: '2026-12-24', fully_verified: false, notes: null, consent_version: 'v', consented_at: '2026-12-24', last_reviewed_at: null,
  audio_files: [], transcriptions: [], question_answers: [], translation_pairs: [], ...over,
})
const qa = (id: string, position: number) => ({ id, position, question_text: 'س', question_language: 'ary' as const, answer_text: 'original', answer_script: 'arabic' as const, alternative_answer: null, context: null,
  reviewed_question_text: null, reviewed_answer_text: 'reviewed', reviewed_alternative_answer: null, check_state: 'unchecked' as const, is_verified: false })

describe('audio type detection', () => {
  it.each([
    [bytes(0x1a, 0x45, 0xdf, 0xa3), 'audio/webm'], [bytes(0, 0, 0, 24, 'ftypM4A '), 'audio/mp4'], [bytes('RIFF', 1, 2, 3, 4, 'WAVE'), 'audio/wav'],
    [bytes('OggS'), 'audio/ogg'], [bytes('ID3'), 'audio/mpeg'], [bytes(0xff, 0xfb), 'audio/mpeg'], [bytes(0xff, 0xf1), null], [bytes('RIFF', 1, 2, 3, 4, 'AVI '), null], [bytes('<html>'), null],
  ])('%#', (b, type) => expect(sniffAudio(b)).toBe(type))
})

describe('exports', () => {
  it('names audio in the catalog format', () => {
    expect(audioName(record(), audio('a'))).toBe('TCH-000123_0402_NS_P0042.webm')
    const r = record({ task_type: 'B', question_answers: [qa('q1', 1), qa('q2', 2)] })
    expect(audioName(r, audio('a', { question_answer_id: 'q2', mime_type: 'audio/mp4' }))).toBe('TCH-000123-2_0402_QA_P0042.m4a')
  })
  it('keeps each recording with its own text when a contribution has several', () => {
    const t = (id: string, position: number, audio_file_id: string) => ({ id, position, audio_file_id, kind: 'spoken' as const, reading_passage_id: null, original_text: `text ${position}`, reviewed_text: null, script: 'arabic' as const,
      translation_text: null, translation_language: null, reviewed_translation_text: null, check_state: 'verified' as const, is_verified: position === 1 })
    // Neither list arrives in order.
    const r = record({ audio_files: [audio('b', { is_verified: false }), audio('a')], transcriptions: [t('t2', 2, 'b'), t('t1', 1, 'a')] })
    expect(textRows([r]).map((x) => [x.sample_id, x.text, x.audio_path, x.audio_verified])).toEqual([
      ['TCH-000123-1', 'text 1', 'audio/TCH-000123-1_0402_NS_P0042.webm', true], ['TCH-000123-2', 'text 2', 'audio/TCH-000123-2_0402_NS_P0042.webm', false]])
    expect(audioRows([r]).map((x) => [x.sample_id, x.text, x.verified])).toEqual([['TCH-000123-2', 'text 2', false], ['TCH-000123-1', 'text 1', true]])
    expect(textRows([record({ audio_files: [audio('a')], transcriptions: [t('t1', 1, 'a')] })])[0]).toMatchObject({ sample_id: 'TCH-000123', audio_path: 'audio/TCH-000123_0402_NS_P0042.webm' })
  })
  it('uses the reviewed text, keeps the original beside it, and never shows storage paths', () => {
    const r = record({ task_type: 'B', question_answers: [qa('q1', 1), qa('q2', 2)], audio_files: [audio('a', { question_answer_id: 'q2' })] })
    expect(textRows([r])[1]).toMatchObject({ sample_id: 'TCH-000123-2', text: 'reviewed', text_original: 'original', text_was_corrected: true, text_verified: false, audio_verified: true })
    expect(audioRows([r])[0]).toMatchObject({ sample_id: 'TCH-000123-2', text: 'reviewed', verified: false, audio_verified: true })
    expect(JSON.stringify([textRows([r]), audioRows([r]), qaRows([r])])).not.toContain('secret')
  })
  it('escapes CSV and JSONL', () => {
    expect(toCsv([{ a: 'x,"y"\nz', b: null, c: true, d: '- أزول', e: '=1+1', f: '-1+1' }])).toBe('\uFEFFa,b,c,d,e,f\r\n"x,""y""\nz",,true,- أزول,\'=1+1,\'-1+1\r\n')
    expect(toJsonl([{ a: 'سطر\nثان' }, { a: '"' }]).trim().split('\n').map((l) => JSON.parse(l).a)).toEqual(['سطر\nثان', '"'])
  })
  it('splits large audio sets without losing any', () => {
    const parts = audioParts([record({ audio_files: [audio('1'), audio('2'), audio('3')] }), record({ audio_files: [audio('4', { file_size_bytes: 900 }), audio('5')] })], 250)
    expect(parts.map((p) => p.map((x) => x.audio.id))).toEqual([['1', '2'], ['3'], ['4'], ['5']])
  })
})

it.each([
  ['https://www.youtube.com/watch?v=abcDEF_12-3&t=5s', 'abcDEF_12-3'], ['youtu.be/abcDEF_12-3?si=xyz', 'abcDEF_12-3'], [' https://m.youtube.com/shorts/abcDEF_12-3 ', 'abcDEF_12-3'],
  ['https://www.youtube.com/@channel', null], ['https://evil.example/watch?v=abcDEF_12-3', null], ['', null],
])('reads YouTube links: %s', (link, id) => expect(youtubeId(link)).toBe(id))

describe('forms and text', () => {
  it('finds Arabic words despite spelling variants and vowel marks', () => {
    expect(searchForm('أمْلُو')).toBe(searchForm('املو'))
    expect(searchForm('الأسرة')).toBe(searchForm('الاسره'))
  })
  it('requires audio and text, and accepts repetitions and borrowed words', () => {
    const d = { task_type: 'A' as const, topic_id: '01.01', dialect: '', notes: '', audio: [], transcriptions: [{ text: ' ', script: 'arabic' as const }] }
    expect(validateDraft(d)).toEqual({ audio0: 'err_audio_required', text0: 'err_text_required' })
    expect(validateDraft({ ...d, audio: [{ clip: {} as never, item_position: 1 }], transcriptions: [{ text: 'أ أ أ weekend', script: 'arabic' }] })).toEqual({})
    // The second of two recordings is missing its audio.
    expect(validateDraft({ ...d, audio: [{ clip: {} as never, item_position: 1 }], transcriptions: [{ text: 'أزول', script: 'arabic' }, { text: 'تانميرت', script: 'arabic' }] })).toEqual({ audio1: 'err_audio_required' })
  })
  it('points to the right question-answer and translation fields', () => {
    const base = { topic_id: null, dialect: '', notes: 'x', audio: [] }
    const q = { question_text: 'سؤال', question_language: 'ar' as const, answer_text: 'جواب', answer_script: 'arabic' as const, alternative_answer: '', context: '' }
    expect(validateDraft({ ...base, task_type: 'B', question_answers: [q, { ...q, answer_text: ' ', alternative_answer: 'ا' }] })).toEqual({ notes: 'err_text_too_short', a1: 'err_text_required', alt1: 'err_text_too_short' })
    const p = { source_text: '', source_language: 'shi' as const, target_text: 'b', target_language: 'fr' as const, shi_script: 'arabic' as const, context: '' }
    expect(validateDraft({ ...base, notes: '', task_type: 'T', translations: [p] })).toEqual({ s0: 'err_text_required', t0: 'err_text_too_short' })
  })
  it('has all three languages and the same placeholders in each', () => {
    for (const [key, row] of Object.entries(strings)) {
      const holes = row.map((s) => (s.match(/\{\w+\}/g) ?? []).sort().join())
      expect(row.every((s) => s.trim()), key).toBe(true)
      expect(new Set(holes).size, key).toBe(1)
    }
  })
  it('turns database errors into readable messages', () => {
    expect(errorKey('duplicate')).toBe('err_duplicate')
    expect(errorKey('TypeError: Failed to fetch')).toBe('err_network')
    expect(errorKey('something else')).toBe('err_unknown')
  })
})
