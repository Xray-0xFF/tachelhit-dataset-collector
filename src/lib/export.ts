import type { AudioRow, ExportRecord, QaRow, TaskType, TranscriptionRow, TranslationRow } from './types'

/** Data-type codes from page 22 of the catalog PDF. TR is added for translations. */
export const DATA_TYPE: Record<TaskType, string> = { A: 'NS', B: 'QA', C: 'RS', T: 'TR' }
const EXTENSION: Record<string, string> = { 'audio/webm': 'webm', 'audio/mp4': 'm4a', 'audio/mpeg': 'mp3', 'audio/wav': 'wav', 'audio/ogg': 'ogg' }

type Value = string | number | boolean | null
export type Row = Record<string, Value>

/** The reviewed version when there is one, otherwise what the contributor wrote. */
const final = (reviewed: string | null, original: string | null) => reviewed ?? original

const itemId = (r: ExportRecord, position: number, count: number) => (count > 1 ? `${r.record_code}-${position}` : r.record_code)

function common(r: ExportRecord) {
  return {
    record_id: r.record_code, topic_id: r.topic_id, category_id: r.category_id, topic_title_ar: r.topic_title,
    task_type: r.task_type, data_type: DATA_TYPE[r.task_type], contributor_id: r.contributor_code, dialect: r.dialect,
  }
}
function closing(r: ExportRecord) {
  return {
    review_status: r.status, consent_public_release: r.consent_public_release, consent_voice_synthesis: r.consent_voice_synthesis,
    consent_version: r.consent_version, submitted_at: r.submitted_at, reviewed_at: r.last_reviewed_at,
  }
}
const transcriptionOf = (r: ExportRecord, a: AudioRow) => r.transcriptions.find((t) => t.audio_file_id === a.id)
/** Audio file name in the catalog's format: TCH-000123_0402_NS_P0042.webm */
export function audioName(r: ExportRecord, a: AudioRow): string {
  const qa = r.question_answers.find((q) => q.id === a.question_answer_id)
  const text = transcriptionOf(r, a)
  const code = qa ? itemId(r, qa.position, r.question_answers.length) : text ? itemId(r, text.position, r.transcriptions.length) : r.record_code
  return `${code}_${(r.topic_id ?? '0000').replace('.', '')}_${DATA_TYPE[r.task_type]}_${r.contributor_code}.${EXTENSION[a.mime_type] ?? 'bin'}`
}
const audioPath = (r: ExportRecord, a: AudioRow | undefined) => (a ? `audio/${audioName(r, a)}` : null)

/** One row per transcription, question-answer pair or translation pair. */
export function textRows(records: ExportRecord[]): Row[] {
  const empty = {
    question: null, question_language: null, text: null, text_original: null, text_was_corrected: false, language: 'shi', script: null,
    alternative_answer: null, translation: null, translation_language: null, context: null, audio_path: null, text_verified: false, audio_verified: null,
  } satisfies Row
  return records.flatMap((r) => {
    const row = (position: number, count: number, fields: Partial<Record<keyof typeof empty, Value>>): Row =>
      ({ sample_id: itemId(r, position, count), ...common(r), ...empty, ...fields, notes: r.notes, ...closing(r) })
    return [
      ...[...r.transcriptions].sort((a, b) => a.position - b.position).map((t: TranscriptionRow) => {
        const audio = r.audio_files.find((a) => a.id === t.audio_file_id)
        return row(t.position, r.transcriptions.length, {
          text: final(t.reviewed_text, t.original_text), text_original: t.original_text, text_was_corrected: t.original_text !== null && t.reviewed_text !== null, script: t.script,
          translation: final(t.reviewed_translation_text, t.translation_text), translation_language: t.translation_language,
          audio_path: audioPath(r, audio), text_verified: t.is_verified, audio_verified: audio?.is_verified ?? null,
        })
      }),
      ...r.question_answers.map((q: QaRow) => {
        const audio = r.audio_files.find((a) => a.question_answer_id === q.id)
        return row(q.position, r.question_answers.length, {
          question: final(q.reviewed_question_text, q.question_text), question_language: q.question_language,
          text: final(q.reviewed_answer_text, q.answer_text), text_original: q.answer_text,
          text_was_corrected: (q.reviewed_answer_text ?? q.reviewed_question_text) !== null, script: q.answer_script,
          alternative_answer: final(q.reviewed_alternative_answer, q.alternative_answer), context: q.context,
          audio_path: audioPath(r, audio), text_verified: q.is_verified, audio_verified: audio?.is_verified ?? null,
        })
      }),
      ...r.translation_pairs.map((p: TranslationRow) => row(p.position, r.translation_pairs.length, {
        text: final(p.reviewed_source_text, p.source_text), text_original: p.source_text, language: p.source_language,
        text_was_corrected: (p.reviewed_source_text ?? p.reviewed_target_text) !== null, script: p.shi_script,
        translation: final(p.reviewed_target_text, p.target_text), translation_language: p.target_language, context: p.context, text_verified: p.is_verified,
      })),
    ]
  })
}

export function qaRows(records: ExportRecord[]): Row[] {
  return records.flatMap((r) => r.question_answers.map((q) => ({
    sample_id: itemId(r, q.position, r.question_answers.length), topic_id: r.topic_id, category_id: r.category_id,
    question: final(q.reviewed_question_text, q.question_text), question_language: q.question_language,
    answer_tachelhit: final(q.reviewed_answer_text, q.answer_text), alternative_answer: final(q.reviewed_alternative_answer, q.alternative_answer),
    context: q.context, script: q.answer_script, dialect: r.dialect, contributor_id: r.contributor_code, verified: q.is_verified, ...closing(r),
  })))
}

export function translationRows(records: ExportRecord[]): Row[] {
  return records.flatMap((r) => r.translation_pairs.map((p) => ({
    sample_id: itemId(r, p.position, r.translation_pairs.length), topic_id: r.topic_id, category_id: r.category_id,
    source_text: final(p.reviewed_source_text, p.source_text), source_language: p.source_language,
    target_text: final(p.reviewed_target_text, p.target_text), target_language: p.target_language,
    tachelhit_script: p.shi_script, context: p.context, dialect: r.dialect, contributor_id: r.contributor_code, verified: p.is_verified, ...closing(r),
  })))
}

/** "verified" is about the text. "audio_verified" is about the recording. */
export function audioRows(records: ExportRecord[]): Row[] {
  return records.flatMap((r) => r.audio_files.map((a) => {
    const q = r.question_answers.find((x) => x.id === a.question_answer_id)
    const t = q ? null : transcriptionOf(r, a)
    return {
      sample_id: audioName(r, a).split('_')[0]!, topic_id: r.topic_id, task_type: r.task_type, audio_path: audioPath(r, a),
      text: q ? final(q.reviewed_answer_text, q.answer_text) : t ? final(t.reviewed_text, t.original_text) : null,
      language: 'shi', dialect: r.dialect, verified: (q ?? t)?.is_verified ?? false, audio_verified: a.is_verified,
      category_id: r.category_id, data_type: DATA_TYPE[r.task_type], contributor_id: r.contributor_code, script: q?.answer_script ?? t?.script ?? null,
      duration_seconds: a.duration_seconds, mime_type: a.mime_type, file_size_bytes: a.file_size_bytes, ...closing(r),
    }
  }))
}

/**
 * Spreadsheet programs run cells that begin with = + @ or - as formulas, and
 * anyone can submit text here. Such cells get a leading apostrophe in CSV.
 * A dash followed by a space is ordinary dialogue and is left alone.
 */
const guard = (s: string) => (/^([=+@\t\r]|-\S)/.test(s) ? `'${s}` : s)
function cell(v: Value | undefined): string {
  if (v === null || v === undefined) return ''
  const s = typeof v === 'string' ? guard(v) : String(v)
  return /[",\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s
}
/** Starts with a byte order mark so that Excel reads Arabic correctly. */
export function toCsv(rows: Row[]): string {
  if (!rows.length) return ''
  const columns = Object.keys(rows[0]!)
  return `\uFEFF${[columns.join(','), ...rows.map((r) => columns.map((c) => cell(r[c])).join(','))].join('\r\n')}\r\n`
}
export const toJson = (rows: Row[]) => JSON.stringify(rows, null, 2)
export const toJsonl = (rows: Row[]) => rows.map((r) => `${JSON.stringify(r)}\n`).join('')

export interface AudioItem { record: ExportRecord; audio: AudioRow }
/** Splits recordings into archives a browser can hold. Nothing is left out. */
export function audioParts(records: ExportRecord[], maxBytes: number): AudioItem[][] {
  const parts: AudioItem[][] = []
  let size = Infinity
  for (const record of records) {
    for (const audio of record.audio_files) {
      if (size + audio.file_size_bytes > maxBytes) {
        parts.push([])
        size = 0
      }
      parts[parts.length - 1]!.push({ record, audio })
      size += audio.file_size_bytes
    }
  }
  return parts
}
