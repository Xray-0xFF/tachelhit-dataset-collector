import { Plus, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router'
import { Recorder } from '../components/Recorder'
import { ReviewStep } from '../components/ReviewStep'
import { TopicHeader } from '../components/TopicHeader'
import { Button, ButtonLink, Choice, Field, Input, Loading, Notice, Select, TextArea } from '../components/ui'
import type { Clip } from '../lib/audio'
import { categoryName, supports, useCatalog, useCatalogState } from '../lib/catalog'
import { validateDraft, type Errors } from '../lib/draft'
import { useI18n } from '../lib/i18n'
import type { Draft, Receipt } from '../lib/submit'
import { supabase } from '../lib/supabase'
import { CATALOG_TYPES, LANGUAGES, OTHER_LANGUAGES, type LanguageCode, type Passage, type Script, type TaskType } from '../lib/types'
import { pickTopic } from './Home'
import { NotFound } from './NotFound'

export function ContributePage() {
  const params = useParams()
  const [query] = useSearchParams()
  const [round, setRound] = useState(0)
  const { topicById, settings } = useCatalog()
  const { t } = useI18n()
  const type = (params.type?.toUpperCase() ?? 'T') as TaskType
  const topicId = params.topicId ?? query.get('topic') ?? ''
  const topic = topicById.get(topicId)
  if (type !== 'T' && (!topic || !CATALOG_TYPES.includes(type))) return <NotFound />
  if (type !== 'T' && !supports(topic!, type)) {
    return <Notice tone="warning" action={<ButtonLink look="secondary" to={`/catalog/${topicId}`}>{t('change_topic')}</ButtonLink>}>{t('type_unavailable')}</Notice>
  }
  if (!settings.submissions_open) return <Notice tone="warning">{t('closed')}</Notice>
  // A new key starts a clean form for each contribution.
  return <ContributeForm key={`${type}-${type === 'T' ? '' : topicId}-${round}`} type={type} topicId={topic?.topic_id ?? null} onAgain={() => setRound(round + 1)} />
}

type Qa = NonNullable<Draft['question_answers']>[number] & { clip: Clip | null; key: number }
type Pair = { shi: string; other: string; context: string; key: number }

const languageDir = (l: LanguageCode, script: Script) => (l === 'shi' ? script !== 'arabic' : l === 'fr' || l === 'en') ? 'ltr' : 'rtl'
const languageTag = (l: LanguageCode, script: Script) => (l === 'shi' ? { arabic: 'shi-Arab', tifinagh: 'shi-Tfng', latin: 'shi-Latn' }[script] : l)

function ContributeForm({ type, topicId, onAgain }: { type: TaskType; topicId: string | null; onAgain: () => void }) {
  const { lang, t } = useI18n()
  const { topicById, topics, categories, settings, progress } = useCatalog()
  const { reload } = useCatalogState()
  const [stage, setStage] = useState<'edit' | 'review' | 'done'>('edit')
  const [receipt, setReceipt] = useState<Receipt | null>(null)
  const [errors, setErrors] = useState<Errors>({})
  const formRef = useRef<HTMLFormElement>(null)

  const [clip, setClip] = useState<Clip | null>(null)
  const [text, setText] = useState('')
  const [script, setScript] = useState<Script>(settings.enabled_scripts[0] ?? 'arabic')
  const [translation, setTranslation] = useState('')
  const [translationLanguage, setTranslationLanguage] = useState<LanguageCode>(lang)
  const [dialect, setDialect] = useState('')
  const [notes, setNotes] = useState('')
  const nextKey = useRef(1)
  const emptyQa = (): Qa => ({ question_text: '', question_language: topicLanguage(topicId) ?? lang, answer_text: '', answer_script: script, alternative_answer: '', context: '', clip: null, key: nextKey.current++ })
  const emptyPair = (): Pair => ({ shi: '', other: '', context: '', key: nextKey.current++ })
  const [qas, setQas] = useState<Qa[]>(() => [emptyQa()])
  const [pairs, setPairs] = useState<Pair[]>(() => [emptyPair()])
  const [fromShi, setFromShi] = useState(true)
  const [otherLanguage, setOtherLanguage] = useState<LanguageCode>(lang)
  const [pairTopic, setPairTopic] = useState(topicId ?? '')

  const [passages, setPassages] = useState<Passage[] | null>(type === 'C' ? null : [])
  const [passageId, setPassageId] = useState('')
  useEffect(() => {
    if (type !== 'C') return
    void supabase.from('reading_passages').select('*').eq('topic_id', topicId).eq('is_active', true).order('created_at').then(({ data }) => {
      setPassages(data ?? [])
      setPassageId(data?.[0]?.id ?? '')
    })
  }, [type, topicId])
  const passage = passages?.find((p) => p.id === passageId)

  const topic = topicById.get((type === 'T' ? pairTopic : topicId) ?? '')
  const draft: Draft = {
    task_type: type, topic_id: topic?.topic_id ?? null, dialect, notes, audio: [],
    ...(type === 'A' && { transcription: { text, script, translation_text: translation, translation_language: translation.trim() ? translationLanguage : undefined }, audio: clip ? [{ clip }] : [] }),
    ...(type === 'C' && { transcription: { text: passage?.text ?? text, script: passage?.script ?? script, passage_id: passage?.id }, audio: clip ? [{ clip }] : [] }),
    ...(type === 'B' && {
      question_answers: qas.map(({ clip: _c, key: _k, ...q }) => ({ ...q, answer_script: script })),
      audio: qas.flatMap((q, i) => (q.clip ? [{ clip: q.clip, question_position: i + 1 }] : [])),
    }),
    ...(type === 'T' && {
      translations: pairs.map((p) => ({
        source_text: fromShi ? p.shi : p.other, source_language: fromShi ? 'shi' as const : otherLanguage,
        target_text: fromShi ? p.other : p.shi, target_language: fromShi ? otherLanguage : 'shi' as const, shi_script: script, context: p.context,
      })),
    }),
  }

  const err = (field: string) => (errors[field] ? t(errors[field]) : null)
  function toReview() {
    const found = validateDraft(draft)
    setErrors(found)
    if (Object.keys(found).length) {
      requestAnimationFrame(() => {
        const bad = formRef.current?.querySelector<HTMLElement>('[data-invalid]')
        bad?.closest('details')?.setAttribute('open', '')
        bad?.scrollIntoView({ block: 'center' })
        bad?.querySelector<HTMLElement>('input,textarea,select,button')?.focus({ preventScroll: true })
      })
      return
    }
    setStage('review')
    window.scrollTo(0, 0)
  }

  if (stage === 'done' && receipt) {
    return <Done receipt={receipt} onSame={onAgain} type={type} nextTopic={pickTopic(topics, new Set([...progress.values()].filter((p) => p.received).map((p) => p.topic_id)), topicId ?? undefined).topic_id} />
  }
  if (stage === 'review') {
    return <ReviewStep draft={draft} topic={topic} onBack={() => setStage('edit')} onDone={(r) => { setReceipt(r); setStage('done'); reload(); window.scrollTo(0, 0) }} />
  }

  const shiProps = { dir: languageDir('shi', script), lang: languageTag('shi', script) }
  const scriptChoice = settings.enabled_scripts.length > 1 && !passage && (
    <Choice legend={t('script')} name="script" value={script} onChange={setScript} options={settings.enabled_scripts.map((s) => ({ value: s, label: t(`script_${s}`) }))} />
  )
  const optional = (
    <details className="rounded-lg border border-line">
      <summary className="min-h-11 px-4 py-2.5 font-medium text-ink">{t('optional_details')}</summary>
      <div className="grid gap-5 border-t border-line p-4">
        {type === 'A' && (
          <>
            <Field label={t('translation')} error={err('translation')}><TextArea dir="auto" maxLength={10000} value={translation} onChange={(e) => setTranslation(e.target.value)} /></Field>
            {translation.trim() && <LanguageSelect label={t('translation_language')} value={translationLanguage} onChange={setTranslationLanguage} options={OTHER_LANGUAGES} />}
          </>
        )}
        <Field label={t('region')} help={t('region_help')}><Input dir="auto" list="regions" maxLength={120} value={dialect} onChange={(e) => setDialect(e.target.value)} /></Field>
        <datalist id="regions">{settings.region_suggestions.map((r) => <option key={r} value={r} />)}</datalist>
        <Field label={t('notes')} error={err('notes')}><TextArea dir="auto" rows={2} maxLength={2000} value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
      </div>
    </details>
  )

  return (
    <div className="mx-auto max-w-2xl">
      {type === 'T' ? <h1 className="mb-2 text-2xl sm:text-3xl">{t('translate_title')}</h1> : <TopicHeader topic={topic!} short />}
      <div className="mb-7 flex flex-wrap items-baseline justify-between gap-x-4">
        <p><strong className="font-medium">{type !== 'T' && `${t(`type_${type}`)}: `}</strong>{t(`desc_${type}`)}</p>
        {type !== 'T' && <Link to={`/catalog/${topicId}`} className="inline-flex min-h-11 items-center text-sm text-teal-dark underline underline-offset-4">{t('change_type')}</Link>}
      </div>

      <form ref={formRef} noValidate className="grid gap-8" onSubmit={(e) => { e.preventDefault(); toReview() }}>
        {type === 'A' && (
          <>
            <Step n={1} title={t('record_title')} error={err('audio')}><Recorder label={t('record_title')} clip={clip} onChange={setClip} maxSeconds={settings.max_recording_seconds} /></Step>
            <Step n={2} title={t('transcription')}>
              <div className="grid gap-4">
                {scriptChoice}
                <Field hideLabel label={t('transcription')} help={t('transcription_help')} error={err('text')}><TextArea {...shiProps} rows={5} maxLength={10000} value={text} onChange={(e) => setText(e.target.value)} /></Field>
              </div>
            </Step>
          </>
        )}

        {type === 'C' && (passages === null ? <Loading label={t('loading')} /> : !passages.length && !settings.allow_own_reading_text ? (
          <Notice action={<ButtonLink look="secondary" to={`/catalog/${topicId}`}>{t('choose_type')}</ButtonLink>}>{t('reading_none')}</Notice>
        ) : (
          <>
            <Step n={1} title={t('reading_text')}>
              <div className="grid gap-4">
                {(passages.length > 1 || (passages.length > 0 && settings.allow_own_reading_text)) && (
                  <Field label={t('reading_pick')}>
                    <Select value={passageId} onChange={(e) => { setPassageId(e.target.value); setClip(null) }}>
                      {passages.map((p) => <option key={p.id} value={p.id}>{p.text.slice(0, 60)}</option>)}
                      {settings.allow_own_reading_text && <option value="">{t('reading_own')}</option>}
                    </Select>
                  </Field>
                )}
                {passage ? (
                  <div>
                    <p dir={languageDir('shi', passage.script)} lang={languageTag('shi', passage.script)} className="rounded-lg bg-mist p-5 text-xl leading-loose whitespace-pre-wrap text-ink">{passage.text}</p>
                    <p className="mt-2 text-sm text-muted">{t('reading_added')}</p>
                  </div>
                ) : (
                  <>
                    {scriptChoice}
                    <Field hideLabel label={t('reading_text')} help={t('reading_own_help')} error={err('text')}><TextArea {...shiProps} rows={4} maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} /></Field>
                  </>
                )}
              </div>
            </Step>
            <Step n={2} title={t('record_title')} error={err('audio')}><Recorder label={t('record_title')} clip={clip} onChange={setClip} maxSeconds={settings.max_recording_seconds} /></Step>
          </>
        ))}

        {type === 'B' && (
          <>
            {scriptChoice}
            {qas.map((q, i) => {
              const set = (patch: Partial<Qa>) => setQas((all) => all.map((x) => (x.key === q.key ? { ...x, ...patch } : x)))
              return (
                <Group key={q.key} title={t('question_n', { n: i + 1 })} onRemove={qas.length > 1 ? () => setQas(qas.filter((x) => x.key !== q.key)) : undefined}>
                  <LanguageSelect label={t('question_language')} value={q.question_language} onChange={(v) => set({ question_language: v })} options={LANGUAGES} />
                  <Field label={t('question')} error={err(`q${i}`)}><TextArea rows={2} maxLength={5000} dir={languageDir(q.question_language, script)} lang={languageTag(q.question_language, script)} value={q.question_text} onChange={(e) => set({ question_text: e.target.value })} /></Field>
                  <Field label={t('answer')} error={err(`a${i}`)}><TextArea {...shiProps} maxLength={10000} value={q.answer_text} onChange={(e) => set({ answer_text: e.target.value })} /></Field>
                  <div>
                    <p className="mb-2 font-medium text-ink">{t('answer_audio')} <span className="text-sm font-normal text-muted">({t('optional')})</span></p>
                    <Recorder compact label={`${t('answer_audio')} ${i + 1}`} clip={q.clip} onChange={(c) => set({ clip: c })} maxSeconds={settings.max_recording_seconds} />
                  </div>
                  <Field label={t('alternative')} tag={t('optional')} error={err(`alt${i}`)}><TextArea {...shiProps} rows={2} maxLength={10000} value={q.alternative_answer} onChange={(e) => set({ alternative_answer: e.target.value })} /></Field>
                  <Field label={t('context')} tag={t('optional')} error={err(`ctx${i}`)}><TextArea dir="auto" rows={2} maxLength={5000} value={q.context} onChange={(e) => set({ context: e.target.value })} /></Field>
                </Group>
              )
            })}
            {qas.length < 20 && <Button look="secondary" className="justify-self-start" onClick={() => setQas([...qas, { ...emptyQa(), question_language: qas[qas.length - 1]!.question_language }])}><Plus aria-hidden className="size-4" />{t('add_question')}</Button>}
          </>
        )}

        {type === 'T' && (
          <>
            <div className="grid gap-5 sm:grid-cols-2">
              <Choice legend={t('direction')} name="direction" value={fromShi ? 'from' : 'to'} onChange={(v) => setFromShi(v === 'from')} options={[{ value: 'from', label: t('from_shi') }, { value: 'to', label: t('to_shi') }]} />
              <LanguageSelect label={t('other_language')} value={otherLanguage} onChange={setOtherLanguage} options={OTHER_LANGUAGES} />
            </div>
            {scriptChoice}
            {pairs.map((p, i) => {
              const set = (patch: Partial<Pair>) => setPairs((all) => all.map((x) => (x.key === p.key ? { ...x, ...patch } : x)))
              const side = (l: LanguageCode, field: 'shi' | 'other', error: string) => (
                <Field key={field} label={t('sentence_in', { l: t(`lang_${l}`) })} error={err(error)}><TextArea rows={2} maxLength={5000} dir={languageDir(l, script)} lang={languageTag(l, script)} value={p[field]} onChange={(e) => set({ [field]: e.target.value })} /></Field>
              )
              return (
                <Group key={p.key} title={t('pair_n', { n: i + 1 })} onRemove={pairs.length > 1 ? () => setPairs(pairs.filter((x) => x.key !== p.key)) : undefined}>
                  {fromShi ? [side('shi', 'shi', `s${i}`), side(otherLanguage, 'other', `t${i}`)] : [side(otherLanguage, 'other', `s${i}`), side('shi', 'shi', `t${i}`)]}
                  <Field label={t('context')} tag={t('optional')} error={err(`ctx${i}`)}><Input dir="auto" maxLength={5000} value={p.context} onChange={(e) => set({ context: e.target.value })} /></Field>
                </Group>
              )
            })}
            {pairs.length < 20 && <Button look="secondary" className="justify-self-start" onClick={() => setPairs([...pairs, emptyPair()])}><Plus aria-hidden className="size-4" />{t('add_pair')}</Button>}
            <Field label={t('topic_optional')} tag={t('optional')}>
              <Select value={pairTopic} onChange={(e) => setPairTopic(e.target.value)}>
                <option value="">{t('no_topic')}</option>
                {categories.map((c) => (
                  <optgroup key={c.id} label={`${c.id} · ${categoryName(c, lang)}`}>
                    {topics.filter((x) => x.category_id === c.id).map((x) => <option key={x.topic_id} value={x.topic_id}>{x.topic_id} · {x.title_ar}</option>)}
                  </optgroup>
                ))}
              </Select>
            </Field>
          </>
        )}

        {(type !== 'C' || passages?.length || (passages && settings.allow_own_reading_text)) && (
          <>
            {optional}
            <div>
              {Object.keys(errors).length > 0 && <div className="mb-4"><Notice tone="error">{t('fix_errors')}</Notice></div>}
              <Button type="submit" className="min-h-13 w-full px-8 sm:w-auto">{t('continue')}</Button>
            </div>
          </>
        )}
      </form>
    </div>
  )
}

/** Topics 27.01 to 27.04 name the language of the question in their title. */
function topicLanguage(topicId: string | null): LanguageCode | null {
  return ({ '27.01': 'ary', '27.02': 'ar', '27.03': 'fr', '27.04': 'en' } as Record<string, LanguageCode>)[topicId ?? ''] ?? null
}

function Step({ n, title, error, children }: { n: number; title: string; error?: string | null; children: React.ReactNode }) {
  return (
    <section data-invalid={error ? '' : undefined}>
      <h2 className="mb-3 flex items-baseline gap-2.5 text-lg"><span className="nums text-teal">{n}</span>{title}</h2>
      {children}
      {error && <p role="alert" className="mt-2 font-medium text-clay">{error}</p>}
    </section>
  )
}

function Group({ title, onRemove, children }: { title: string; onRemove?: () => void; children: React.ReactNode }) {
  const { t } = useI18n()
  return (
    <fieldset className="border-t border-ink pt-3">
      <legend className="sr-only">{title}</legend>
      <div className="mb-3 flex min-h-11 items-center justify-between">
        <h2 aria-hidden className="text-lg">{title}</h2>
        {onRemove && <Button look="quiet" onClick={onRemove} aria-label={`${t('remove')}: ${title}`}><Trash2 aria-hidden className="size-4" />{t('remove')}</Button>}
      </div>
      <div className="grid gap-5">{children}</div>
    </fieldset>
  )
}

function LanguageSelect({ label, value, options, onChange }: { label: string; value: LanguageCode; options: LanguageCode[]; onChange: (l: LanguageCode) => void }) {
  const { t } = useI18n()
  return (
    <Field label={label}>
      <Select value={value} onChange={(e) => onChange(e.target.value as LanguageCode)}>{options.map((l) => <option key={l} value={l}>{t(`lang_${l}`)}</option>)}</Select>
    </Field>
  )
}

function Done({ receipt, type, nextTopic, onSame }: { receipt: Receipt; type: TaskType; nextTopic: string; onSame: () => void }) {
  const { t } = useI18n()
  const [copied, setCopied] = useState(false)
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => heading.current?.focus(), [])
  return (
    <div className="mx-auto max-w-xl">
      <h1 ref={heading} tabIndex={-1} className="text-2xl outline-none sm:text-3xl">{t('done_title')}</h1>
      <p className="mt-2">{t('done_text')}</p>
      <div className="mt-6 rounded-lg bg-teal-soft p-5">
        <dl className="grid grid-cols-[auto_1fr] items-baseline gap-x-5 gap-y-2">
          <dt>{t('record_number')}</dt><dd dir="ltr" className="nums text-lg font-semibold text-ink rtl:text-right" data-testid="record-code">{receipt.record_code}</dd>
          <dt>{t('withdrawal_code')}</dt><dd dir="ltr" className="nums text-lg font-semibold text-ink rtl:text-right" data-testid="withdrawal-code">{receipt.withdrawal_code}</dd>
        </dl>
        <p className="mt-3 text-sm">{t('keep_code')}</p>
        <Button look="secondary" className="mt-3" onClick={() => void navigator.clipboard?.writeText(`${receipt.record_code} ${receipt.withdrawal_code}`).then(() => setCopied(true), () => {})}>{t(copied ? 'copied' : 'copy')}</Button>
      </div>
      <div className="mt-7 flex flex-wrap gap-3">
        <Button onClick={() => { onSame(); window.scrollTo(0, 0) }}>{t(type === 'T' ? 'add_pair' : 'same_topic')}</Button>
        <ButtonLink look="secondary" to={`/catalog/${nextTopic}`}>{t('next_topic')}</ButtonLink>
      </div>
    </div>
  )
}
