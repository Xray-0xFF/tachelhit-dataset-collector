import { useEffect, useState, type ReactNode } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { Button, Field, Notice, TextArea } from '../components/ui'
import { Player } from '../components/Player'
import { formatTime, sniffBlob } from '../lib/audio'
import { useCatalog, useCatalogState } from '../lib/catalog'
import { supabase } from '../lib/supabase'
import type { AudioRow, CheckState, QaRow, Status, TaskType, TranscriptionRow, TranslationRow } from '../lib/types'
import { purgeFiles } from './Overview'
import { Any, LANGUAGE_NAMES, Loaded, PageTitle, STATUS_NAMES, StatusBadge, TYPE_NAMES, megabytes, message, useLoad, when } from './shared'

interface Detail {
  id: string; record_code: string; topic_id: string | null; task_type: TaskType; status: Status; dialect: string | null; notes: string | null
  consent_research: boolean; consent_public_release: boolean; consent_voice_synthesis: boolean; consent_version: string; consented_at: string
  submitted_at: string; updated_at: string; possible_duplicate_of: string | null; contributors: { anonymous_code: string } | null
  audio_files: AudioRow[]; transcriptions: TranscriptionRow[]; question_answers: QaRow[]; translation_pairs: TranslationRow[]
  reviews: { id: string; decision: string; review_note: string | null; created_at: string; admin_user_id: string | null }[]
}
type Edits = Record<string, string>

export function SubmissionDetail() {
  const { id } = useParams()
  const page = useLoad(async () => {
    const { data, error } = await supabase.from('submissions')
      .select('*, contributors(anonymous_code), audio_files(*), transcriptions(*), question_answers(*), translation_pairs(*), reviews(*)')
      .eq('id', id).order('created_at', { referencedTable: 'reviews', ascending: false }).order('position', { referencedTable: 'transcriptions' }).order('position', { referencedTable: 'question_answers' }).order('position', { referencedTable: 'translation_pairs' }).maybeSingle()
    if (error) throw error
    if (!data) throw new Error('not_found')
    return data as unknown as Detail
  }, [id])
  // updated_at in the key resets the form after each save.
  return <Loaded from={page}>{(d) => <ReviewForm key={d.id + d.updated_at} d={d} onSaved={page.reload} />}</Loaded>
}

function ReviewForm({ d, onSaved }: { d: Detail; onSaved: () => void }) {
  const navigate = useNavigate()
  const { topicById, categoryById } = useCatalog()
  const { reload: reloadCatalog } = useCatalogState()
  const [edits, setEdits] = useState<Edits>({})
  const [checks, setChecks] = useState<Record<string, CheckState>>({})
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const topic = topicById.get(d.topic_id ?? '')
  const category = topic && categoryById.get(topic.category_id)
  const closed = d.status === 'withdrawn'

  const text = (row: { id: string }, field: string, current: string | null) => edits[`${row.id}:${field}`] ?? current ?? ''
  const check = (row: { id: string; check_state: CheckState }) => checks[row.id] ?? row.check_state
  // A recording sent without text has nothing to verify until a reviewer writes it.
  const written = (t: TranscriptionRow) => text(t, 'text', t.reviewed_text ?? t.original_text).trim() !== ''
  const items = [...d.transcriptions, ...d.question_answers, ...d.translation_pairs, ...d.audio_files]
  const unchecked = items.filter((x) => check(x) !== 'verified' || ('original_text' in x && !written(x))).length
  const dirty = Object.keys(edits).length + Object.keys(checks).length > 0 || note.trim() !== ''

  async function save(decision: Status | null) {
    setBusy(decision ?? 'save')
    setError(null)
    const { error } = await supabase.rpc('review_submission', {
      p_submission_id: d.id, p_decision: decision, p_note: note, p_expected_updated_at: d.updated_at,
      p_edits: {
        transcriptions: d.transcriptions.map((t) => ({ id: t.id, check_state: check(t), text: text(t, 'text', t.reviewed_text ?? t.original_text), translation_text: text(t, 'translation', t.reviewed_translation_text ?? t.translation_text) })),
        question_answers: d.question_answers.map((q) => ({ id: q.id, check_state: check(q), question_text: text(q, 'question', q.reviewed_question_text ?? q.question_text), answer_text: text(q, 'answer', q.reviewed_answer_text ?? q.answer_text), alternative_answer: text(q, 'alternative', q.reviewed_alternative_answer ?? q.alternative_answer) })),
        translation_pairs: d.translation_pairs.map((p) => ({ id: p.id, check_state: check(p), source_text: text(p, 'source', p.reviewed_source_text ?? p.source_text), target_text: text(p, 'target', p.reviewed_target_text ?? p.target_text) })),
        audio_files: d.audio_files.map((a) => ({ id: a.id, check_state: check(a) })),
      },
    })
    setBusy(null)
    if (error) return setError(message(error))
    reloadCatalog()
    onSaved()
  }
  async function nextPending() {
    const { data } = await supabase.from('submission_list').select('id').eq('status', 'pending').neq('id', d.id).order('seq').limit(1)
    navigate(data?.[0] ? `/admin/submissions/${data[0].id}` : '/admin/submissions?status=pending')
  }

  const editor = (row: { id: string }, field: string, label: string, original: string | null, reviewed: string | null, ltr = false) => {
    const value = text(row, field, reviewed ?? original)
    return (
      <div>
        <Field label={label}><TextArea dir={ltr ? 'ltr' : 'auto'} disabled={closed} rows={Math.min(10, Math.max(2, Math.ceil(value.length / 70)))} value={value} onChange={(e) => setEdits({ ...edits, [`${row.id}:${field}`]: e.target.value })} /></Field>
        {original !== null && value.trim() !== original && <div className="mt-1.5 border-s-4 border-line bg-mist px-3 py-2 text-sm"><span className="text-muted">Original, kept unchanged: </span><Any className="whitespace-pre-wrap text-ink">{original}</Any></div>}
      </div>
    )
  }
  const checker = (row: { id: string; check_state: CheckState }, label: string) => <Check id={row.id} label={label} value={check(row)} disabled={closed} onChange={(v) => setChecks({ ...checks, [row.id]: v })} />
  const audio = (a: AudioRow | undefined) => a && <div className="grid gap-3 rounded-md border border-line p-4 sm:p-5"><Recording audio={a} code={d.record_code} />{checker(a, 'Recording quality')}</div>

  return (
    <>
      <PageTitle aside={<Button look="secondary" onClick={() => void nextPending()}>Next pending</Button>}>
        <span className="nums">{d.record_code}</span> <span className="ms-2 align-middle text-base font-normal"><StatusBadge status={d.status} /></span>
      </PageTitle>
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-10">
        <div className="grid min-w-0 content-start gap-6">
          <div className="on-sun bg-sun p-4 text-ink sm:p-5">
            <p className="font-medium">{TYPE_NAMES[d.task_type]}</p>
            {topic ? <p className="text-xl"><span className="nums font-bold">{topic.topic_id}</span> <Any className="font-bold">{topic.title_ar}</Any> <span className="text-base">({category?.name_en})</span></p> : <p>{d.topic_id ?? 'No catalog topic'}</p>}
            {topic?.opening_question_ar && <p><Any>{topic.opening_question_ar}</Any></p>}
          </div>
          {d.possible_duplicate_of && <Notice tone="warning">Another contributor sent the same text. <Link className="underline" to={`/admin/submissions/${d.possible_duplicate_of}`}>Compare</Link>. This can be a legitimate shared answer.</Notice>}
          {closed && <Notice>The contributor withdrew this. Its text and audio are gone and only the record number remains.</Notice>}

          {d.transcriptions.map((t) => (
            <section key={t.id} className={`grid gap-4 ${d.transcriptions.length > 1 ? 'border-t-2 border-ink pt-4' : ''}`}>
              {d.transcriptions.length > 1 && <h2 className="text-lg">Recording {t.position}</h2>}
              {audio(d.audio_files.find((a) => a.id === t.audio_file_id))}
              {editor(t, 'text', t.kind === 'spoken' ? 'Transcription' : `Text that was read${t.reading_passage_id ? ' (from your reading texts)' : ' (written by the contributor)'}`, t.original_text, t.reviewed_text, t.script !== 'arabic')}
              {t.translation_text !== null && editor(t, 'translation', `Translation or summary (${LANGUAGE_NAMES[t.translation_language!]})`, t.translation_text, t.reviewed_translation_text)}
              {t.original_text === null && <p className="text-sm">The contributor sent no text. {written(t) ? 'This one was written by a reviewer.' : 'You can listen and write it here, or leave it empty.'}</p>}
              {written(t) && checker(t, t.kind === 'spoken' ? 'Transcription matches the recording' : 'Text matches the recording')}
            </section>
          ))}
          {d.question_answers.map((q) => (
            <section key={q.id} className="grid gap-4 border-t-2 border-ink pt-4">
              <h2 className="text-lg">Pair {q.position}</h2>
              {editor(q, 'question', `Question (${LANGUAGE_NAMES[q.question_language]})`, q.question_text, q.reviewed_question_text)}
              {editor(q, 'answer', 'Answer (Tachelhit)', q.answer_text, q.reviewed_answer_text, q.answer_script !== 'arabic')}
              {q.alternative_answer !== null && editor(q, 'alternative', 'Alternative answer', q.alternative_answer, q.reviewed_alternative_answer, q.answer_script !== 'arabic')}
              {q.context && <p><span className="text-muted">Context: </span><Any>{q.context}</Any></p>}
              {audio(d.audio_files.find((a) => a.question_answer_id === q.id))}
              {checker(q, 'Answer is correct')}
            </section>
          ))}
          {d.translation_pairs.map((p) => (
            <section key={p.id} className="grid gap-4 border-t-2 border-ink pt-4">
              <h2 className="text-lg">Pair {p.position}</h2>
              {editor(p, 'source', `Source (${LANGUAGE_NAMES[p.source_language]})`, p.source_text, p.reviewed_source_text)}
              {editor(p, 'target', `Translation (${LANGUAGE_NAMES[p.target_language]})`, p.target_text, p.reviewed_target_text)}
              {p.context && <p><span className="text-muted">Context: </span><Any>{p.context}</Any></p>}
              {checker(p, 'Translation is correct')}
            </section>
          ))}
        </div>

        <div className="grid content-start gap-6">
          {!closed && (
            <section className="grid gap-3 rounded-md border-t-4 border-ink bg-mist p-4 sm:p-5">
              <h2 className="text-xl">Decision</h2>
              <Field label="Internal note" help="Required to reject or ask for a correction. Contributors do not see it."><TextArea dir="auto" maxLength={4000} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
              {unchecked > 0 && <p className="text-sm">{unchecked} of {items.length} checks are not marked verified. You can still approve; exports will show them as unverified.</p>}
              {error && <Notice tone="error">{error}</Notice>}
              <Button busy={busy === 'approved'} disabled={busy !== null} onClick={() => void save('approved')}>{d.status === 'approved' ? 'Save and keep approved' : 'Approve'}</Button>
              <Button look="secondary" busy={busy === 'needs_correction'} disabled={busy !== null} onClick={() => void save('needs_correction')}>Needs correction</Button>
              <Button look="danger" busy={busy === 'rejected'} disabled={busy !== null} onClick={() => void save('rejected')}>Reject</Button>
              <Button look="quiet" busy={busy === 'save'} disabled={busy !== null || !dirty} onClick={() => void save(null)}>Save without deciding</Button>
            </section>
          )}
          <section>
            <h2 className="mb-2 text-lg">Details</h2>
            <dl className="grid gap-2 text-[0.95rem]">
              <Info label="Contributor">{d.contributors?.anonymous_code ?? '–'}</Info>
              <Info label="Dialect or region"><Any>{d.dialect ?? '–'}</Any></Info>
              <Info label="Contributor's notes"><Any className="whitespace-pre-wrap">{d.notes ?? '–'}</Any></Info>
              <Info label="Received">{when(d.submitted_at)}</Info>
            </dl>
          </section>
          <section>
            <h2 className="mb-2 text-lg">Consent</h2>
            <dl className="grid gap-2 text-[0.95rem]">
              <Info label="Research and model training">{d.consent_research ? 'Yes' : 'No'}</Info>
              <Info label="Public release">{d.consent_public_release ? 'Yes' : 'No'}</Info>
              <Info label="Voice synthesis">{d.consent_voice_synthesis ? 'Yes' : 'No'}</Info>
              <Info label="Given">{when(d.consented_at)}, policy {d.consent_version}</Info>
            </dl>
          </section>
          <section>
            <h2 className="mb-2 text-lg">Review history</h2>
            {!d.reviews.length ? <p className="text-muted">Not reviewed yet.</p> : (
              <ol className="grid gap-3">
                {d.reviews.map((r) => <li key={r.id} className="border-s-2 border-line ps-3"><p className="font-medium text-ink">{STATUS_NAMES[r.decision as Status] ?? 'Edited'}</p><p className="text-sm text-muted">{when(r.created_at)} · <Reviewer id={r.admin_user_id} /></p>{r.review_note && <p><Any className="whitespace-pre-wrap">{r.review_note}</Any></p>}</li>)}
              </ol>
            )}
          </section>
          <DeleteBox id={d.id} code={d.record_code} />
        </div>
      </div>
    </>
  )
}

const Info = ({ label, children }: { label: string; children: ReactNode }) => <div><dt className="text-sm text-muted">{label}</dt><dd className="text-ink">{children}</dd></div>

function Reviewer({ id }: { id: string | null }) {
  const [me, setMe] = useState<string>()
  useEffect(() => void supabase.auth.getSession().then(({ data }) => setMe(data.session?.user.id)), [])
  return <>{id === null ? 'former administrator' : id === me ? 'you' : `reviewer ${id.slice(0, 8)}`}</>
}

function Check({ id, label, value, onChange, disabled }: { id: string; label: string; value: CheckState; onChange: (v: CheckState) => void; disabled: boolean }) {
  return (
    <fieldset disabled={disabled} className="flex flex-wrap items-center gap-1.5">
      <legend className="float-start me-3 text-[0.95rem] font-semibold text-ink">{label}:</legend>
      {([['unchecked', 'Not checked'], ['verified', 'Verified'], ['issue', 'Problem']] as const).map(([v, text]) => (
        <label key={v} className={`flex min-h-10 items-center gap-2 rounded-md border border-line px-3 text-ink hover:border-ink ${{ unchecked: 'has-checked:border-ink has-checked:bg-mist', verified: 'has-checked:border-teal has-checked:bg-teal-soft', issue: 'has-checked:border-clay has-checked:bg-clay-soft' }[v]}`}><input type="radio" name={id} checked={value === v} onChange={() => onChange(v)} className="size-4" />{text}</label>
      ))}
    </fieldset>
  )
}

/** Downloads the private file with the administrator's own session. */
function Recording({ audio, code }: { audio: AudioRow; code: string }) {
  const file = useLoad(async () => {
    const { data, error } = await supabase.storage.from('recordings').download(audio.storage_path)
    if (error) throw new Error('The recording could not be opened.')
    return { blob: data, url: URL.createObjectURL(data), real: await sniffBlob(data) }
  }, [audio.storage_path])
  const url = file.data?.url
  useEffect(() => () => void (url && URL.revokeObjectURL(url)), [url])
  return (
    <Loaded from={file}>
      {({ blob, url, real }) => (
        <>
          <Player admin blob={blob} url={url} seconds={audio.duration_seconds} downloadName={audio.original_filename ?? `${code}.${audio.storage_path.split('.').pop()}`} />
          <p className="mt-1.5 text-sm text-muted">{audio.duration_seconds ? `${formatTime(audio.duration_seconds)} · ` : ''}{megabytes(audio.file_size_bytes)} · {audio.mime_type}{audio.original_filename && <> · uploaded file</>}</p>
          {real !== audio.mime_type && <div className="mt-2"><Notice tone="error">The file’s content is not {audio.mime_type}. Do not approve it without checking.</Notice></div>}
        </>
      )}
    </Loaded>
  )
}

function DeleteBox({ id, code }: { id: string; code: string }) {
  const navigate = useNavigate()
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  if (!confirming) return <Button look="quiet" className="justify-self-start px-0! text-clay!" onClick={() => setConfirming(true)}>Delete this submission</Button>
  return (
    <div className="grid gap-3 border-s-4 border-clay bg-clay-soft p-4">
      <p className="text-clay">Delete {code} with its text, audio, consent record and history? This cannot be undone.</p>
      {error && <p role="alert" className="font-medium text-clay">{error}</p>}
      <div className="flex gap-2">
        <Button look="danger" busy={busy} onClick={async () => {
          setBusy(true)
          const { error } = await supabase.rpc('delete_submission', { p_submission_id: id })
          if (error) {
            setBusy(false)
            return setError(message(error))
          }
          // If this fails, the overview still offers to erase the file.
          await purgeFiles().catch(() => {})
          navigate('/admin/submissions')
        }}>Delete permanently</Button>
        <Button look="secondary" disabled={busy} onClick={() => setConfirming(false)}>Cancel</Button>
      </div>
    </div>
  )
}
