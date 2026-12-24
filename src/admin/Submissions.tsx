import { ArrowDown, ArrowUp } from 'lucide-react'
import { Link } from 'react-router'
import { Button, Field, Input, Select } from '../components/ui'
import { useCatalog } from '../lib/catalog'
import { useQueryFilters } from '../lib/query'
import { supabase } from '../lib/supabase'
import type { SubmissionListRow } from '../lib/types'
import { Any, Loaded, PageTitle, STATUS_NAMES, StatusBadge, TYPE_NAMES, td, th, useLoad, when } from './shared'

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
      <button type="button" className="inline-flex min-h-8 items-center gap-1 hover:text-ink" onClick={() => set({ sort: key, dir: sort === key && !ascending ? 'asc' : '' })}>
        {label}{sort === key && (ascending ? <ArrowUp aria-hidden className="size-3.5" /> : <ArrowDown aria-hidden className="size-3.5" />)}
      </button>
    </th>
  )
  return (
    <>
      <PageTitle>Submissions</PageTitle>
      <form role="search" onSubmit={(e) => { e.preventDefault(); set({ q: String(new FormData(e.currentTarget).get('q')) }) }} className="mb-5 grid gap-3 rounded-lg bg-mist p-4 sm:grid-cols-3 xl:grid-cols-6">
        <Field label="Search"><Input key={get('q')} name="q" type="search" dir="auto" defaultValue={get('q')} placeholder="TCH-…, P0001, topic" onBlur={(e) => e.target.value !== get('q') && set({ q: e.target.value })} /></Field>
        <Field label="Status"><Select value={get('status')} onChange={(e) => set({ status: e.target.value })}><option value="">Any</option>{Object.entries(STATUS_NAMES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
        <Field label="Type"><Select value={get('type')} onChange={(e) => set({ type: e.target.value })}><option value="">Any</option>{Object.entries(TYPE_NAMES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
        <Field label="Category"><Select value={get('category')} onChange={(e) => set({ category: e.target.value })}><option value="">Any</option>{categories.map((c) => <option key={c.id} value={c.id}>{c.id} · {c.name_en}</option>)}</Select></Field>
        <Field label="Verified"><Select value={get('verified')} onChange={(e) => set({ verified: e.target.value })}><option value="">Any</option><option value="yes">Everything verified</option><option value="no">Not fully verified</option></Select></Field>
        <label className="flex min-h-11 items-center gap-2 self-end"><input type="checkbox" className="size-5" checked={Boolean(get('duplicate'))} onChange={(e) => set({ duplicate: e.target.checked ? '1' : '' })} />Possible duplicates</label>
      </form>
      <Loaded from={result}>
        {({ rows, count }) => !rows.length ? <p className="rounded-lg bg-mist p-6">No submissions match these filters.</p> : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-4xl border-t border-ink">
                <thead><tr className="border-b border-line">{heading('record_code', 'ID')}{heading('status', 'Status')}{heading('task_type', 'Type')}{heading('topic_id', 'Topic')}<th className={th}>Category</th><th className={th}>Contributor</th><th className={th}>Region</th>{heading('submitted_at', 'Received')}</tr></thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.id} className="border-b border-line hover:bg-mist">
                      <td className={td}><Link to={`/admin/submissions/${r.id}`} className="nums font-medium whitespace-nowrap text-teal-dark underline underline-offset-4">{r.record_code}</Link></td>
                      <td className={td}><StatusBadge status={r.status} />{r.possible_duplicate && <span className="block text-sm text-amber">Possible duplicate</span>}</td>
                      <td className={`${td} whitespace-nowrap`}>{TYPE_NAMES[r.task_type]}</td>
                      <td className={td}>{r.topic_id ? <><span className="nums font-medium text-ink">{r.topic_id}</span> <Any>{r.topic_title}</Any></> : '–'}</td>
                      <td className={`${td} text-sm`}>{r.category_name_en ?? '–'}</td>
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
