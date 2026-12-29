import * as z from 'zod/mini'
import type { StringKey } from './strings'
import type { Draft } from './submit'

export type Errors = Record<string, StringKey>
const key = (k: StringKey) => k

const letters = (v: string) => v.replace(/\s/g, '').length
const longEnough = z.refine<string>((v) => letters(v) === 0 || letters(v) >= 2, key('err_text_too_short'))
const optional = z.optional(z.string().check(longEnough))
const required = z.string().check(z.refine((v) => letters(v) > 0, key('err_text_required')), longEnough)

/** The same rules the database enforces, checked early to give quick feedback. */
const schema = z.object({
  notes: optional,
  transcription: z.optional(z.object({ text: required })),
  transcriptions: z.optional(z.array(z.object({ text: optional, translation_text: optional }))),
  question_answers: z.optional(z.array(z.object({ question_text: required, answer_text: required, alternative_answer: optional, context: optional }))),
  translations: z.optional(z.array(z.object({ source_text: required, target_text: required, context: optional }))),
})
/** Names the form uses to show an error beside the right field. */
const FIELD: Record<string, string> = { text: 'text', translation_text: 'translation', question_text: 'q', answer_text: 'a', alternative_answer: 'alt', context: 'ctx', source_text: 's', target_text: 't' }

export function validateDraft(d: Draft): Errors {
  const errors: Errors = {}
  if (d.task_type === 'C' && !d.audio.length) errors.audio = 'err_audio_required'
  d.transcriptions?.forEach((_, i) => {
    if (!d.audio.some((a) => a.item_position === i + 1)) errors[`audio${i}`] = 'err_audio_required'
  })
  for (const { path, message } of schema.safeParse(d).error?.issues ?? []) {
    const [group, second, third] = path
    const field = group === 'transcription' ? 'text' : third !== undefined ? `${FIELD[String(third)]}${String(second)}` : String(group)
    errors[field] ??= message as StringKey
  }
  return errors
}
