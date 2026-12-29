import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { useI18n } from '../lib/i18n'
import { newRequestId, submit, SubmitError, type ConsentChoices, type Draft, type Receipt } from '../lib/submit'
import type { StringKey } from '../lib/strings'
import type { Topic } from '../lib/types'
import { Player } from './Player'
import { Ar, Button, Notice } from './ui'

export function ReviewStep({ draft, topic, onBack, onDone }: { draft: Draft; topic: Topic | undefined; onBack: () => void; onDone: (r: Receipt) => void }) {
  const { t } = useI18n()
  // Retrying with the same ID continues the same submission. Changing a consent
  // choice needs a new ID, because the first attempt stored the old choice.
  const [requestId, setRequestId] = useState(newRequestId)
  const [consent, setConsent] = useState<ConsentChoices>({ research: false, adult_or_guardian: false, public_release: false, voice_synthesis: false })
  const [showMissing, setShowMissing] = useState(false)
  const [progress, setProgress] = useState<number | null>(null)
  const [error, setError] = useState<StringKey | null>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const sending = progress !== null
  useEffect(() => heading.current?.focus(), [])
  useEffect(() => {
    if (!sending) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    addEventListener('beforeunload', warn)
    return () => removeEventListener('beforeunload', warn)
  }, [sending])

  async function send() {
    if (!consent.research || !consent.adult_or_guardian) return setShowMissing(true)
    setError(null)
    setProgress(0)
    try {
      onDone(await submit(requestId, draft, consent, setProgress))
    } catch (e) {
      setError(e instanceof SubmitError ? e.key : 'err_unknown')
      setProgress(null)
    }
  }

  const check = (key: keyof ConsentChoices, label: StringKey, required: boolean) => (
    <label className="flex items-start gap-3 rounded-md border border-line p-3.5 transition-colors hover:border-field has-checked:border-teal has-checked:bg-teal-soft">
      <input type="checkbox" className="mt-1 size-5 shrink-0" checked={consent[key]} disabled={sending} aria-required={required}
        onChange={(e) => { setConsent({ ...consent, [key]: e.target.checked }); setRequestId(newRequestId()); setShowMissing(false) }} />
      <span className="text-ink">{t(label)} <span className={`text-sm ${required ? 'font-semibold text-ink' : 'text-muted'}`}>({t(required ? 'required' : 'optional')})</span></span>
    </label>
  )

  return (
    <div>
      <h1 ref={heading} tabIndex={-1} className="mb-5 text-3xl outline-none">{t('review_title')}</h1>
      <div className="grid gap-4 border-y-2 border-ink py-5">
        {topic && <dl><Row label={t('topic')}><span className="nums" dir="ltr">{topic.topic_id}</span> · <Ar>{topic.title_ar}</Ar></Row></dl>}
        {draft.transcription && (
          <dl className="grid gap-4">
            {draft.audio[0] && <Row label={t('your_recording')}><div className="mt-1.5"><Player blob={draft.audio[0].clip.blob} url={draft.audio[0].clip.url} seconds={draft.audio[0].clip.seconds} /></div></Row>}
            <Row label={t('reading_text')}><Text>{draft.transcription.text}</Text></Row>
          </dl>
        )}
        {draft.transcriptions?.map((x, i, all) => {
          const audio = draft.audio.find((a) => a.item_position === i + 1)
          return (
            <dl key={i} className="grid gap-3 border-t border-line pt-3">
              {audio && <Row label={all.length > 1 ? t('recording_n', { n: i + 1 }) : t('your_recording')}><div className="mt-1.5"><Player blob={audio.clip.blob} url={audio.clip.url} seconds={audio.clip.seconds} /></div></Row>}
              <Row label={t('transcription')}>{x.text.trim() ? <Text>{x.text}</Text> : <span className="text-muted">{t('not_written')}</span>}</Row>
              {x.translation_text?.trim() && <Row label={`${t('translation')} · ${t(`lang_${x.translation_language!}`)}`}><Text>{x.translation_text}</Text></Row>}
            </dl>
          )
        })}
        {draft.question_answers?.map((q, i) => {
          const audio = draft.audio.find((a) => a.question_position === i + 1)
          return (
            <dl key={i} className="grid gap-3 border-t border-line pt-3">
              <Row label={`${t('question')} ${i + 1} · ${t(`lang_${q.question_language}`)}`}><Text>{q.question_text}</Text></Row>
              <Row label={t('answer')}><Text>{q.answer_text}</Text>{audio && <div className="mt-2"><Player blob={audio.clip.blob} url={audio.clip.url} seconds={audio.clip.seconds} /></div>}</Row>
              {q.alternative_answer.trim() && <Row label={t('alternative')}><Text>{q.alternative_answer}</Text></Row>}
              {q.context.trim() && <Row label={t('context')}><Text>{q.context}</Text></Row>}
            </dl>
          )
        })}
        {draft.translations?.map((p, i) => (
          <dl key={i} className="grid gap-3 border-t border-line pt-3">
            <Row label={t(`lang_${p.source_language}`)}><Text>{p.source_text}</Text></Row>
            <Row label={t(`lang_${p.target_language}`)}><Text>{p.target_text}</Text></Row>
            {p.context.trim() && <Row label={t('context')}><Text>{p.context}</Text></Row>}
          </dl>
        ))}
        {draft.dialect.trim() && <dl><Row label={t('region')}><bdi>{draft.dialect}</bdi></Row></dl>}
        {draft.notes.trim() && <dl><Row label={t('notes')}><Text>{draft.notes}</Text></Row></dl>}
      </div>
      <Button look="quiet" className="mt-2 px-0!" disabled={sending} onClick={onBack}>{t('back_edit')}</Button>

      <section aria-labelledby="consent" className="mt-8">
        <h2 id="consent" className="mb-2 text-xl">{t('consent_title')}</h2>
        <p>{t('consent_summary')} {t('privacy_3')} <Link to="/data-use" target="_blank" className="link">{t('read_policy')}</Link></p>
        <div className="mt-4 grid gap-2">
          {check('research', 'consent_research', true)}
          {check('adult_or_guardian', 'consent_age', true)}
          {check('public_release', 'consent_public', false)}
          {draft.audio.length > 0 && check('voice_synthesis', 'consent_voice', false)}
        </div>
      </section>

      <div className="mt-6 grid gap-4">
        {showMissing && <Notice tone="error">{t('consent_missing')}</Notice>}
        {error && <Notice tone="error"><strong className="block font-medium text-clay">{t('not_saved')}</strong>{t(error)}</Notice>}
        {sending && (
          <div role="status">
            <p className="mb-2 text-ink">{draft.audio.length ? t('uploading', { p: progress }) : t('sending')} {t('keep_open')}</p>
            {draft.audio.length > 0 && <progress max={100} value={progress} aria-hidden className="h-2.5 w-full accent-teal" />}
          </div>
        )}
        <Button className="min-h-14 w-full px-8 text-lg sm:w-auto sm:justify-self-start" busy={sending} onClick={() => void send()}>{t(error ? 'retry' : 'submit')}</Button>
      </div>
    </div>
  )
}

const Row = ({ label, children }: { label: string; children: ReactNode }) => <div><dt className="text-sm text-muted">{label}</dt><dd className="text-lg text-ink">{children}</dd></div>
const Text = ({ children }: { children: string }) => <p dir="auto" className="whitespace-pre-wrap">{children.trim()}</p>
