import { useState } from 'react'
import { Button, Field, Notice, Select, TextArea } from '../components/ui'
import { supports, useCatalog } from '../lib/catalog'
import { supabase } from '../lib/supabase'
import type { Passage, Script } from '../lib/types'
import { Any, Empty, Loaded, PageTitle, message, useLoad } from './shared'

const SCRIPT_NAMES: Record<Script, string> = { arabic: 'Arabic script', tifinagh: 'Tifinagh', latin: 'Latin script' }

export function Passages() {
  const { topics, categories, topicById, settings } = useCatalog()
  const [topicId, setTopicId] = useState('')
  const [script, setScript] = useState<Script>(settings.enabled_scripts[0]!)
  const [text, setText] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const list = useLoad(async () => {
    const { data, error } = await supabase.from('reading_passages').select('*').order('topic_id').order('created_at')
    if (error) throw error
    return data as Passage[]
  }, [])

  async function run(action: PromiseLike<{ error: { message: string } | null }>) {
    setBusy(true)
    setError(null)
    const { error } = await action
    setBusy(false)
    if (error) setError(message(error))
    else list.reload()
    return !error
  }
  return (
    <>
      <PageTitle>Reading texts</PageTitle>
      <p className="-mt-3 mb-5 max-w-prose">Texts for contributors to read aloud (type C). The PDF catalog contains none, so everything here is your own addition and is labelled that way on the website.</p>
      <form className="mb-8 grid max-w-3xl gap-4 rounded-md bg-mist p-4 sm:p-6" onSubmit={async (e) => {
        e.preventDefault()
        // Several sentences can be pasted at once, one per line.
        const rows = text.split('\n').map((l) => l.trim()).filter(Boolean).map((line) => ({ topic_id: topicId, text: line, script }))
        if (rows.length && (await run(supabase.from('reading_passages').insert(rows)))) setText('')
      }}>
        <Field label="Topic">
          <Select required value={topicId} onChange={(e) => setTopicId(e.target.value)}>
            <option value="">Choose a topic</option>
            {categories.map((c) => <optgroup key={c.id} label={`${c.id} · ${c.name_en}`}>{topics.filter((t) => t.category_id === c.id && supports(t, 'C')).map((t) => <option key={t.topic_id} value={t.topic_id}>{t.topic_id} · {t.title_ar}</option>)}</optgroup>)}
          </Select>
        </Field>
        <Field label="Writing system"><Select value={script} onChange={(e) => setScript(e.target.value as Script)}>{Object.entries(SCRIPT_NAMES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
        <Field label="Texts" help="One text per line. Each line becomes a separate reading."><TextArea required dir={script === 'arabic' ? 'rtl' : 'ltr'} rows={4} value={text} onChange={(e) => setText(e.target.value)} /></Field>
        {error && <Notice tone="error">{error}</Notice>}
        <Button type="submit" busy={busy} className="justify-self-start">Add</Button>
      </form>
      <Loaded from={list}>
        {(rows) => !rows.length ? <Empty>No reading texts yet.{settings.allow_own_reading_text && ' Contributors can still write their own text and read it.'}</Empty> : (
          <ul className="border-t-2 border-ink">
            {rows.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-line py-3">
                <div className="min-w-0 flex-1 basis-72"><p className="text-sm text-muted">{p.topic_id} <Any>{topicById.get(p.topic_id)?.title_ar}</Any> · {SCRIPT_NAMES[p.script]}{!p.is_active && ' · hidden'}</p><p className="text-lg text-ink"><Any>{p.text}</Any></p></div>
                <Button look="secondary" disabled={busy} onClick={() => void run(supabase.from('reading_passages').update({ is_active: !p.is_active }).eq('id', p.id))}>{p.is_active ? 'Hide' : 'Show'}</Button>
                <Button look="quiet" className="text-clay!" disabled={busy} onClick={() => void run(supabase.from('reading_passages').delete().eq('id', p.id))}>Delete</Button>
              </li>
            ))}
          </ul>
        )}
      </Loaded>
    </>
  )
}
