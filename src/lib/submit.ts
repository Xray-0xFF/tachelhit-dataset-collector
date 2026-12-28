import { CONSENT_VERSION } from './consent'
import { strings, type StringKey } from './strings'
import { SUPABASE_KEY, SUPABASE_URL, supabase } from './supabase'
import type { Clip } from './audio'
import type { LanguageCode, Script, TaskType } from './types'

export interface Draft {
  task_type: TaskType
  topic_id: string | null
  dialect: string
  notes: string
  /** Type A: one entry per recording. */
  transcriptions?: { text: string; script: Script; translation_text?: string; translation_language?: LanguageCode }[]
  /** Type C. */
  transcription?: { text: string; script: Script; passage_id?: string }
  question_answers?: { question_text: string; question_language: LanguageCode; answer_text: string; answer_script: Script; alternative_answer: string; context: string }[]
  translations?: { source_text: string; source_language: LanguageCode; target_text: string; target_language: LanguageCode; shi_script: Script; context: string }[]
  /** Positions start at 1 and name the question or transcription a recording belongs to. */
  audio: { clip: Clip; question_position?: number; item_position?: number }[]
}
export interface ConsentChoices { research: boolean; adult_or_guardian: boolean; public_release: boolean; voice_synthesis: boolean }
export interface Receipt { record_code: string; withdrawal_code: string }

export class SubmitError extends Error {
  constructor(public key: StringKey) {
    super(key)
  }
}
/** Turns a database error code into the key of a translated message. */
export function errorKey(message: string | undefined): StringKey {
  const key = `err_${message}`
  if (key in strings) return key as StringKey
  return /fetch|network|load failed|timeout/i.test(message ?? '') ? 'err_network' : 'err_unknown'
}

let memoryKey: string | null = null
/** Random key that links one browser's contributions. The database keeps only its hash. */
function contributorKey(): string {
  const fresh = () => Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => b.toString(16).padStart(2, '0')).join('')
  try {
    const saved = localStorage.getItem('contributor-key')
    if (saved) return saved
    const key = memoryKey ?? fresh()
    localStorage.setItem('contributor-key', key)
    return key
  } catch {
    return (memoryKey ??= fresh())
  }
}

export function newRequestId(): string {
  const b = crypto.getRandomValues(new Uint8Array(16))
  b[6] = (b[6]! & 0x0f) | 0x40
  b[8] = (b[8]! & 0x3f) | 0x80
  const h = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('')
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
}

function upload(path: string, clip: Clip, onProgress: (bytes: number) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('POST', `${SUPABASE_URL}/storage/v1/object/recordings/${path}`)
    xhr.setRequestHeader('apikey', SUPABASE_KEY)
    xhr.setRequestHeader('content-type', clip.mime)
    xhr.upload.onprogress = (e) => onProgress(e.loaded)
    xhr.onload = () => {
      // "Duplicate" means an earlier attempt already delivered this file. The
      // database compares its size before it accepts the submission.
      if (xhr.status < 300 || /duplicate|already exists/i.test(xhr.responseText)) return resolve()
      reject(new SubmitError(xhr.status === 413 ? 'err_audio_too_large' : 'err_audio_missing'))
    }
    xhr.onerror = xhr.ontimeout = () => reject(new SubmitError('err_network'))
    xhr.timeout = 10 * 60 * 1000
    xhr.send(clip.blob)
  })
}

/**
 * Sends a contribution and resolves only once the database confirms that the
 * text and every audio file are stored. Calling it again with the same
 * requestId continues the earlier attempt instead of creating a second record.
 */
export async function submit(requestId: string, draft: Draft, consent: ConsentChoices, onProgress: (percent: number) => void): Promise<Receipt> {
  const key = contributorKey()
  const { audio, ...text } = draft
  const begun = await supabase.rpc('begin_submission', {
    p: {
      ...text, client_request_id: requestId, contributor_key: key, consent: { ...consent, version: CONSENT_VERSION },
      audio: audio.map((a) => ({
        mime_type: a.clip.mime, size_bytes: a.clip.blob.size, original_filename: a.clip.filename,
        duration_seconds: a.clip.seconds?.toFixed(2), question_position: a.question_position, item_position: a.item_position,
      })),
    },
  })
  if (begun.error) throw new SubmitError(errorKey(begun.error.message))
  let result = begun.data
  if (!result.complete) {
    const total = audio.reduce((n, a) => n + a.clip.blob.size, 0)
    let sent = 0
    for (const [i, a] of audio.entries()) {
      await upload(result.uploads[i].path, a.clip, (n) => onProgress(Math.min(99, Math.round(((sent + n) / total) * 100))))
      sent += a.clip.blob.size
    }
    const done = await supabase.rpc('finalize_submission', { p_submission_id: result.submission_id, p_contributor_key: key })
    if (done.error) throw new SubmitError(errorKey(done.error.message))
    result = done.data
  }
  const receipt: Receipt = { record_code: result.record_code, withdrawal_code: result.withdrawal_code }
  saveReceipts([receipt, ...loadReceipts()])
  return receipt
}

export function loadReceipts(): Receipt[] {
  try {
    return JSON.parse(localStorage.getItem('receipts') ?? '[]')
  } catch {
    return []
  }
}
export function saveReceipts(list: Receipt[]) {
  try {
    localStorage.setItem('receipts', JSON.stringify(list.slice(0, 200)))
  } catch {
    // The codes are also shown on screen.
  }
}
