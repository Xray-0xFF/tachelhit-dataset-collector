import { useDeferredValue, useMemo, useState } from 'react'
import { Link } from 'react-router'
import { boxState } from '../components/ProgressBoxes'
import { Button, Field, Input, Notice, Select } from '../components/ui'
import { progressKey, searchTopics, supports, useCatalog, useCatalogState } from '../lib/catalog'
import { supabase } from '../lib/supabase'
import { CATALOG_TYPES, type CatalogType, type Progress } from '../lib/types'
import { Any, Empty, PageTitle, TYPE_NAMES, message, td, th, toolbar } from './shared'

const FILTERS = { '': 'All topics', none: 'No contributions', below: 'Below target', pending: 'Pending review', untargeted: 'No target set', done: 'Target reached' }
type Filter = keyof typeof FILTERS

function matches(filter: Filter, p: Progress | undefined) {
  switch (filter) {
    case 'none': return !p?.received
    case 'below': return p?.target != null && p.approved < p.target
    case 'pending': return Boolean(p?.pending)
    case 'untargeted': return p?.target == null
    case 'done': return boxState(p) === 'done'
    default: return true
  }
}

export function ProgressPage() {
  const { topics, categories, categoryById, progress } = useCatalog()
  const { reload } = useCatalogState()
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('')
  const [type, setType] = useState<CatalogType | ''>('')
  const [filter, setFilter] = useState<Filter>('')
  const [target, setTarget] = useState('')
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null)
  const q = useDeferredValue(query)
  const types = type ? [type] : CATALOG_TYPES

  const shown = useMemo(() => {
    const list = searchTopics(topics, categoryById, q).filter((t) => (!category || t.category_id === category) &&
      types.some((k) => supports(t, k) && matches(filter, progress.get(progressKey(t.topic_id, k)))))
    // Topics with the longest review queue come first when looking at pending work.
    const pending = (id: string) => types.reduce((n, k) => n + (progress.get(progressKey(id, k))?.pending ?? 0), 0)
    return filter === 'pending' ? [...list].sort((a, b) => pending(b.topic_id) - pending(a.topic_id)) : list
  }, [topics, categoryById, progress, q, category, type, filter])

  const targeted = [...progress.values()].filter((p) => p.target !== null)
  const reached = targeted.filter((p) => p.approved >= p.target!).length

  async function applyTarget(value: number | null) {
    setBusy(true)
    setResult(null)
    const { data, error } = await supabase.rpc('set_targets', { p_topic_ids: shown.map((t) => t.topic_id), p_task_types: types, p_target: value })
    setBusy(false)
    if (error) return setResult({ ok: false, text: message(error) })
    setResult({ ok: true, text: value === null ? `Removed ${data} target(s).` : `Set ${data} target(s) to ${value}.` })
    reload()
  }

  return (
    <>
      <PageTitle>Progress and targets</PageTitle>
      <p className="-mt-3 mb-5 max-w-prose">{targeted.length ? `${reached} of ${targeted.length} targets reached. ` : 'No targets are set yet. '}Only approved contributions count towards a target. Type B counts question-answer pairs; A and C count recordings.</p>
      <div className={`${toolbar} grid-cols-2 xl:grid-cols-4`}>
        <Field label="Search"><Input type="search" dir="auto" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Topic ID or title" /></Field>
        <Field label="Category"><Select value={category} onChange={(e) => setCategory(e.target.value)}><option value="">Any</option>{categories.map((c) => <option key={c.id} value={c.id}>{c.id} · {c.name_en}</option>)}</Select></Field>
        <Field label="Type"><Select value={type} onChange={(e) => setType(e.target.value as CatalogType | '')}><option value="">Any</option>{CATALOG_TYPES.map((k) => <option key={k} value={k}>{TYPE_NAMES[k]}</option>)}</Select></Field>
        <Field label="Show"><Select value={filter} onChange={(e) => setFilter(e.target.value as Filter)}>{Object.entries(FILTERS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
      </div>
      <form className="my-5 flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); void applyTarget(Number(target)) }}>
        <div className="w-32"><Field label="Target"><Input type="number" min={1} max={100000} required value={target} onChange={(e) => setTarget(e.target.value)} /></Field></div>
        <Button type="submit" busy={busy} disabled={!shown.length}>Set for {shown.length} topic(s), {type ? `type ${type}` : 'types A, B and C'}</Button>
        <Button look="quiet" disabled={busy || !shown.length} onClick={() => void applyTarget(null)}>Remove these targets</Button>
      </form>
      {result && <div className="mb-5"><Notice tone={result.ok ? 'success' : 'error'}>{result.text}</Notice></div>}
      {!shown.length ? <Empty>No topics match these filters.</Empty> : (
        <>
        <ul className="border-t-2 border-ink md:hidden">
          {shown.map((t) => (
            <li key={t.topic_id} className="border-b border-line py-3">
              <Link to={`/admin/submissions?q=${t.topic_id}`} className="font-medium text-ink"><span className="nums">{t.topic_id}</span> <Any>{t.title_ar}</Any></Link>
              <dl className="mt-1.5 grid gap-1.5">{types.map((k) => <div key={k} className="grid grid-cols-[8.5rem_1fr] gap-2"><dt className="text-sm text-muted">{TYPE_NAMES[k]}</dt><dd>{supports(t, k) ? <Cell p={progress.get(progressKey(t.topic_id, k))} /> : 'Not offered'}</dd></div>)}</dl>
            </li>
          ))}
        </ul>
        <div className="hidden overflow-x-auto md:block">
          <table className="w-full min-w-3xl">
            <thead><tr className="border-b-2 border-ink"><th className={th}>ID</th><th className={th}>Topic</th>{CATALOG_TYPES.map((k) => <th key={k} className={th}>{TYPE_NAMES[k]}</th>)}</tr></thead>
            <tbody>
              {shown.map((t) => (
                <tr key={t.topic_id} className="border-b border-line transition-colors hover:bg-sun-soft">
                  <td className={`${td} nums font-medium text-ink`}>{t.topic_id}</td>
                  <td className={td}><Link to={`/admin/submissions?q=${t.topic_id}`} className="hover:underline"><Any className="font-medium text-ink">{t.title_ar}</Any></Link></td>
                  {CATALOG_TYPES.map((k) => <td key={k} className={td}>{supports(t, k) ? <Cell p={progress.get(progressKey(t.topic_id, k))} /> : 'Not offered'}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        </>
      )}
    </>
  )
}

function Cell({ p }: { p: Progress | undefined }) {
  const approved = p?.approved ?? 0
  const target = p?.target ?? null
  return (
    <div className="nums min-w-36 text-sm">
      <p className={p?.received || target !== null ? 'text-ink' : 'text-muted'}>
        {!p?.received && target === null ? 'Not started' : <><strong className="text-base font-semibold">{approved}</strong>{target !== null ? ` of ${target} approved` : ' approved'}</>}
      </p>
      {target !== null && <div aria-hidden className="my-1 h-2 bg-line"><div className="h-full bg-teal" style={{ width: `${Math.min(100, (approved / target) * 100)}%` }} /></div>}
      {(p?.received || target !== null) && <p className="text-muted">{[target !== null && `${Math.max(0, target - approved)} remaining`, p?.received ? `${p.received} received` : 'not started', p?.pending && `${p.pending} pending`].filter(Boolean).join(' · ')}</p>}
    </div>
  )
}
