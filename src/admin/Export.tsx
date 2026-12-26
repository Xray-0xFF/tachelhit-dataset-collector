import { Zip, ZipPassThrough, strToU8 } from 'fflate'
import { Download } from 'lucide-react'
import { useState } from 'react'
import { Button, Field, Input, Notice, Select } from '../components/ui'
import { useCatalog } from '../lib/catalog'
import { audioName, audioParts, audioRows, qaRows, textRows, toCsv, toJson, toJsonl, translationRows, type AudioItem, type Row } from '../lib/export'
import { supabase } from '../lib/supabase'
import type { ExportRecord, Status } from '../lib/types'
import { PageTitle, STATUS_NAMES, TYPE_NAMES, megabytes, message, toolbar } from './shared'

const PAGE = 200
const PART_BYTES = 150 * 1024 * 1024

async function fetchRecords(filters: object, onProgress: (n: number) => void): Promise<ExportRecord[]> {
  const all: ExportRecord[] = []
  for (;;) {
    const { data, error } = await supabase.rpc('export_records', { p_filters: filters, p_after: all[all.length - 1]?.seq ?? 0, p_limit: PAGE })
    if (error) throw error
    all.push(...(data as ExportRecord[]))
    onProgress(all.length)
    if (data.length < PAGE) return all
  }
}

function save(name: string, content: BlobPart[], type: string) {
  const url = URL.createObjectURL(new Blob(content, { type }))
  const a = Object.assign(document.createElement('a'), { href: url, download: name })
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 60000)
}

/** Builds one archive. Any missing file stops it, so no archive is silently incomplete. */
async function buildZip(items: AudioItem[], about: string, onProgress: (n: number) => void): Promise<BlobPart[]> {
  const chunks: BlobPart[] = []
  let failure: Error | null = null
  const zip = new Zip((error, chunk) => {
    if (error) failure = error
    else chunks.push(chunk as Uint8Array<ArrayBuffer>)
  })
  const add = (name: string, data: Uint8Array) => {
    const entry = new ZipPassThrough(name)
    zip.add(entry)
    entry.push(data, true)
  }
  const ids = new Map<string, Set<string>>()
  for (const [i, { record, audio }] of items.entries()) {
    const { data, error } = await supabase.storage.from('recordings').download(audio.storage_path)
    if (error) throw new Error(`the recording for ${record.record_code} could not be downloaded. No archive was made.`)
    add(`audio/${audioName(record, audio)}`, new Uint8Array(await data.arrayBuffer()))
    ids.set(record.id, (ids.get(record.id) ?? new Set()).add(audio.id))
    onProgress(i + 1)
  }
  const rows = audioRows([...new Map(items.map((x) => [x.record.id, x.record])).values()].map((r) => ({ ...r, audio_files: r.audio_files.filter((a) => ids.get(r.id)!.has(a.id)) })))
  add('manifest.csv', strToU8(toCsv(rows)))
  add('manifest.json', strToU8(toJson(rows)))
  add('about.txt', strToU8(about))
  zip.end()
  if (failure) throw failure
  return chunks
}

export function ExportPage() {
  const { categories, topics } = useCatalog()
  const [f, setF] = useState({ status: 'approved', category_id: '', topic_id: '', task_type: '', dialect: '', from: '', to: '', verified: '', consent: '' })
  const [records, setRecords] = useState<ExportRecord[] | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const change = (patch: Partial<typeof f>) => {
    setF({ ...f, ...patch })
    setRecords(null)
  }
  const day = (value: string, plus = 0) => {
    if (!value) return null
    const d = new Date(`${value}T00:00`)
    d.setDate(d.getDate() + plus)
    return d.toISOString()
  }
  const filters = {
    statuses: [f.status], category_id: f.category_id || null, topic_id: f.topic_id || null, task_type: f.task_type || null, dialect: f.dialect.trim() || null,
    from: day(f.from), to: day(f.to, 1), verified: f.verified || null, public_release: f.consent === 'public' || null, voice_synthesis: f.consent === 'voice' || null,
  }
  async function work(label: string, task: () => Promise<void>) {
    setBusy(label)
    setError(null)
    try {
      await task()
    } catch (e) {
      setError(message(e as Error))
    }
    setBusy(null)
  }
  // Exports of unapproved data carry their status in the file name.
  const stem = `tachelhit${f.status === 'approved' ? '' : `-${f.status.toUpperCase()}`}-${new Date().toISOString().slice(0, 10)}`
  const about = records && [
    'Tachelhit dataset export', `Created: ${new Date().toISOString()}`, `Records: ${records.length}`,
    `Filters: ${JSON.stringify(Object.fromEntries(Object.entries(filters).filter(([, v]) => v !== null)))}`, '',
    'Audio files are the unmodified originals. "verified" refers to the text and "audio_verified" to the recording.',
    'Before training, split by contributor_id so that no speaker appears in more than one split.',
    'Public release is allowed only where consent_public_release is true, and voice synthesis only where consent_voice_synthesis is true.', '',
  ].join('\n')

  const sets: [string, string, Row[], ('csv' | 'json' | 'jsonl')[]][] = records ? [
    ['All text records', 'records', textRows(records), ['csv', 'json', 'jsonl']],
    ['Question-answer pairs', 'question-answer', qaRows(records), ['jsonl', 'csv', 'json']],
    ['Translation pairs', 'translations', translationRows(records), ['jsonl', 'csv', 'json']],
    ['Audio manifest', 'audio-manifest', audioRows(records), ['csv', 'json']],
  ] : []
  const parts = records ? audioParts(records, PART_BYTES) : []

  return (
    <>
      <PageTitle>Export</PageTitle>
      <form className={`${toolbar} gap-4 sm:grid-cols-2 sm:p-6 xl:grid-cols-3`} onSubmit={(e) => {
        e.preventDefault()
        void work('Loading records…', async () => setRecords(await fetchRecords(filters, (n) => setBusy(`Loading records: ${n}`))))
      }}>
        <Field label="Review status"><Select value={f.status} onChange={(e) => change({ status: e.target.value })}>{(['approved', 'pending', 'needs_correction', 'rejected'] as Status[]).map((s) => <option key={s} value={s}>{STATUS_NAMES[s]}</option>)}</Select></Field>
        <Field label="Verification"><Select value={f.verified} onChange={(e) => change({ verified: e.target.value })}><option value="">Any</option><option value="true">Everything verified</option><option value="false">Not fully verified</option></Select></Field>
        <Field label="Consent"><Select value={f.consent} onChange={(e) => change({ consent: e.target.value })}><option value="">Research use (all records)</option><option value="public">Allowed for public release</option><option value="voice">Allowed for voice synthesis</option></Select></Field>
        <Field label="Category"><Select value={f.category_id} onChange={(e) => change({ category_id: e.target.value, topic_id: '' })}><option value="">Any</option>{categories.map((c) => <option key={c.id} value={c.id}>{c.id} · {c.name_en}</option>)}</Select></Field>
        <Field label="Topic"><Select value={f.topic_id} onChange={(e) => change({ topic_id: e.target.value })}><option value="">Any</option>{topics.filter((t) => !f.category_id || t.category_id === f.category_id).map((t) => <option key={t.topic_id} value={t.topic_id}>{t.topic_id} · {t.title_ar}</option>)}</Select></Field>
        <Field label="Contribution type"><Select value={f.task_type} onChange={(e) => change({ task_type: e.target.value })}><option value="">Any</option>{Object.entries(TYPE_NAMES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
        <Field label="Dialect or region contains"><Input dir="auto" value={f.dialect} onChange={(e) => change({ dialect: e.target.value })} /></Field>
        <Field label="Received from"><Input type="date" value={f.from} onChange={(e) => change({ from: e.target.value })} /></Field>
        <Field label="Received until"><Input type="date" value={f.to} onChange={(e) => change({ to: e.target.value })} /></Field>
        <Button type="submit" busy={busy?.startsWith('Loading')} disabled={busy !== null} className="min-h-12 justify-self-start px-6 sm:col-span-full">Prepare export</Button>
      </form>

      <div aria-live="polite" className="my-5 grid gap-3">
        {f.status !== 'approved' && <Notice tone="warning">These records are not approved. Do not use them as training data.</Notice>}
        {busy && <p className="text-ink">{busy}</p>}
        {error && <Notice tone="error">{error}</Notice>}
        {records?.length === 0 && <Notice>No records match these filters.</Notice>}
      </div>

      {records && records.length > 0 && (
        <>
          <h2 className="mb-3 text-xl">{records.length} submission(s) ready</h2>
          <ul className="border-t-2 border-ink">
            {sets.map(([label, name, rows, formats]) => (
              <li key={name} className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line py-3">
                <p className="flex-1 basis-56"><span className="font-medium text-ink">{label}</span> <span className="nums text-muted">{rows.length} rows</span></p>
                <div className="flex gap-2">{formats.map((k) => (
                  <Button key={k} look="secondary" disabled={!rows.length} aria-label={`${label}, ${k.toUpperCase()}`} onClick={() => save(`${stem}-${name}.${k}`, [{ csv: toCsv, json: toJson, jsonl: toJsonl }[k](rows)], { csv: 'text/csv;charset=utf-8', json: 'application/json', jsonl: 'application/x-ndjson' }[k])}><Download aria-hidden className="size-4" />{k.toUpperCase()}</Button>
                ))}</div>
              </li>
            ))}
            <li className="grid gap-2 py-3">
              <p><span className="font-medium text-ink">Audio files with manifest</span> <span className="nums text-muted">{parts.flat().length} recordings, {megabytes(parts.flat().reduce((n, x) => n + x.audio.file_size_bytes, 0))}</span></p>
              {parts.length > 1 && <p className="text-sm text-muted">Split into {parts.length} archives of up to {megabytes(PART_BYTES)}. Download every part for the full set.</p>}
              <div className="flex flex-wrap gap-2">{parts.map((items, i) => {
                const label = parts.length > 1 ? `ZIP part ${i + 1} of ${parts.length}` : 'ZIP'
                return <Button key={i} look="secondary" disabled={busy !== null} onClick={() => void work('Preparing archive…', async () => save(`${stem}-audio${parts.length > 1 ? `-part${i + 1}of${parts.length}` : ''}.zip`, await buildZip(items, about!, (n) => setBusy(`Adding recording ${n} of ${items.length}`)), 'application/zip'))}><Download aria-hidden className="size-4" />{label}</Button>
              })}</div>
            </li>
          </ul>
        </>
      )}
    </>
  )
}
