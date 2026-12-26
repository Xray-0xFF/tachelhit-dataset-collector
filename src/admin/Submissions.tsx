import { ArrowDown, ArrowUp } from 'lucide-react'
import { Link } from 'react-router'
import { Button, Field, Input, Select } from '../components/ui'
import { useCatalog } from '../lib/catalog'
import { useQueryFilters } from '../lib/query'
import { supabase } from '../lib/supabase'
import type { SubmissionListRow } from '../lib/types'
import { Any, Empty, Loaded, PageTitle, STATUS_NAMES, StatusBadge, TYPE_NAMES, td, th, toolbar, useLoad, when } from './shared'

const PAGE = 25
const SORTS = { record_code: 'seq', submitted_at: 'submitted_at', topic_id: 'topic_id', task_type: 'task_type', status: 'status' } as const

export function Submissions() {
  const { categories } = useCatalog()
  const [params, update] = useQueryFilters()
  const get = (k: string) => params.get(k) ?? ''
  // Any change of filter goes back to the first page.
  const set = (values: Record<string, string>) => update({ page: '', ...values })
  const sort = (get('sort') in SORTS ? get('sort') : 'submitted_at') as keyof typeof SORTS
  const ascending = get('dir') === 'asc'
  const page = Math.max(1, Number(get('page')) || 1)

  const result = useLoad(async () => {
    let q = supabase.from('submission_list').select('*', { count: 'exact' })
    if (get('status')) q = q.eq('status', get('status'))
    if (get('type')) q = q.eq('task_type', get('type'))
    if (get('category')) q = q.eq('category_id', get('category'))
    if (get('verified')) q = q.eq('fully_verified', get('verified') === 'yes')
    if (get('duplicate')) q = q.eq('possible_duplicate', true)
    const words = get('q').replace(/[%_\\]/g, '\\$&').trim()
    for (const w of words.split(/\s+/).filter(Boolean)) q = q.ilike('search', `%${w}%`)
    const { data, count, error } = await q.order(SORTS[sort], { ascending, nullsFirst: false }).order('seq', { ascending: false }).range((page - 1) * PAGE, page * PAGE - 1)
    if (error) throw error
    return { rows: data as SubmissionListRow[], count: count ?? 0 }
  }, [params.toString()])

  const heading = (key: keyof typeof SORTS, label: string) => (
    <th className={th} aria-sort={sort === key ? (ascending ? 'ascending' : 'descending') : 'none'}>
      <button type="button" className="inline-flex min-h-8 items-center gap-1 underline-offset-4 hover:underline" onClick={() => set({ sort: key, dir: sort === key && !ascending ? 'asc' : '' })}>
        {label}{sort === key && (ascending ? <ArrowUp aria-hidden className="size-3.5" /> : <ArrowDown aria-hidden className="size-3.5" />)}
      </button>
    </th>
  )
  return (
    <>
      <PageTitle>Submissions</PageTitle>
      <div role="group" aria-label="Status" className="mb-4 flex overflow-x-auto border-b border-line">
        {[['', 'All'], ...Object.entries(STATUS_NAMES)].map(([k, v]) => (
          <button key={k} type="button" aria-pressed={get('status') === k} onClick={() => set({ status: k! })} className={`min-h-11 shrink-0 border-b-4 px-3.5 text-ink focus-visible:-outline-offset-4 ${get('status') === k ? 'border-teal font-semibold' : 'border-transparent hover:border-line'}`}>{v}</button>
        ))}
      </div>
      <form role="search" onSubmit={(e) => { e.preventDefault(); set({ q: String(new FormData(e.currentTarget).get('q')) }) }} className={`${toolbar} mb-5 grid-cols-2 lg:grid-cols-[minmax(12rem,1.5fr)_repeat(3,1fr)_auto]`}>
        <div className="col-span-2 lg:col-span-1"><Field label="Search"><Input key={get('q')} name="q" type="search" dir="auto" defaultValue={get('q')} placeholder="TCH-…, P0001, topic" onBlur={(e) => e.target.value !== get('q') && set({ q: e.target.value })} /></Field></div>
        <Field label="Type"><Select value={get('type')} onChange={(e) => set({ type: e.target.value })}><option value="">Any</option>{Object.entries(TYPE_NAMES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
        <Field label="Category"><Select value={get('category')} onChange={(e) => set({ category: e.target.value })}><option value="">Any</option>{categories.map((c) => <option key={c.id} value={c.id}>{c.id} · {c.name_en}</option>)}</Select></Field>
        <Field label="Verified"><Select value={get('verified')} onChange={(e) => set({ verified: e.target.value })}><option value="">Any</option><option value="yes">Everything verified</option><option value="no">Not fully verified</option></Select></Field>
        <label className="flex min-h-11 items-center gap-2 self-end text-ink"><input type="checkbox" className="size-5" checked={Boolean(get('duplicate'))} onChange={(e) => set({ duplicate: e.target.checked ? '1' : '' })} />Possible duplicates</label>
      </form>
      <Loaded from={result}>
        {({ rows, count }) => !rows.length ? <Empty>No submissions match these filters.</Empty> : (
          <>
            <ul className="border-t-2 border-ink md:hidden">
              {rows.map((r) => (
                <li key={r.id} className="border-b border-line">
                  <Link to={`/admin/submissions/${r.id}`} className="grid gap-1 py-3">
                    <span className="flex items-center justify-between gap-3"><span className="nums font-semibold text-teal-dark underline underline-offset-4">{r.record_code}</span><StatusBadge status={r.status} /></span>
                    <span className="text-ink">{r.topic_id && <span className="nums">{r.topic_id} </span>}<Any>{r.topic_title ?? 'No catalog topic'}</Any></span>
                    <span className="text-sm text-muted">{[TYPE_NAMES[r.task_type], r.contributor_code, when(r.submitted_at)].filter(Boolean).join(' · ')}</span>
                    {r.possible_duplicate && <span className="text-sm font-medium text-amber">Possible duplicate</span>}
                  </Link>
                </li>
              ))}
            </ul>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-4xl">
                <thead><tr className="border-b-2 border-ink">{heading('record_code', 'ID')}{heading('status', 'Status')}{heading('task_type', 'Type')}{heading('topic_id', 'Topic')}<th className={th}>Contributor</th><th className={th}>Region</th>{heading('submitted_at', 'Received')}</tr></thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.id} className="border-b border-line transition-colors hover:bg-sun-soft">
                      <td className={td}><Link to={`/admin/submissions/${r.id}`} className="nums font-semibold whitespace-nowrap text-teal-dark underline underline-offset-4">{r.record_code}</Link></td>
                      <td className={td}><StatusBadge status={r.status} />{r.possible_duplicate && <span className="mt-0.5 block text-sm font-medium text-amber">Possible duplicate</span>}</td>
                      <td className={`${td} whitespace-nowrap`}>{TYPE_NAMES[r.task_type]}</td>
                      <td className={td}>{r.topic_id ? <><span className="nums font-medium text-ink">{r.topic_id}</span> <Any className="text-ink">{r.topic_title}</Any><span className="block text-sm text-muted">{r.category_name_en}</span></> : '–'}</td>
                      <td className={`${td} nums`}>{r.contributor_code ?? '–'}</td>
                      <td className={`${td} text-sm`}><Any>{r.dialect ?? '–'}</Any></td>
                      <td className={`${td} text-sm whitespace-nowrap`}>{when(r.submitted_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <nav aria-label="Pages" className="mt-4 flex items-center justify-between gap-3">
              <p className="nums text-muted">{(page - 1) * PAGE + 1}–{(page - 1) * PAGE + rows.length} of {count}</p>
              <div className="flex gap-2">
                <Button look="secondary" disabled={page === 1} onClick={() => set({ page: String(page - 1) })}>Previous</Button>
                <Button look="secondary" disabled={page * PAGE >= count} onClick={() => set({ page: String(page + 1) })}>Next</Button>
              </div>
            </nav>
          </>
        )}
      </Loaded>
    </>
  )
}
