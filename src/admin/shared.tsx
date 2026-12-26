import { useCallback, useEffect, useState, type DependencyList, type ReactNode } from 'react'
import { Button, Loading, Notice } from '../components/ui'
import { useCatalogState } from '../lib/catalog'
import type { Status, TaskType } from '../lib/types'

export const TYPE_NAMES: Record<TaskType, string> = { A: 'A · Natural speech', B: 'B · Question and answer', C: 'C · Reading aloud', T: 'Translation' }
export const STATUS_NAMES: Record<Status, string> = { pending: 'Pending', approved: 'Approved', rejected: 'Rejected', needs_correction: 'Needs correction', withdrawn: 'Withdrawn' }
export const LANGUAGE_NAMES = { shi: 'Tachelhit', ary: 'Darija', ar: 'Arabic', fr: 'French', en: 'English' } as const

const MESSAGES: Record<string, string> = {
  stale: 'This submission changed while you had it open. Reload it, then save again.',
  note_required: 'Write a reason first. It is needed when you reject or ask for a correction.',
  not_found: 'This submission no longer exists.',
  not_authorized: 'Your session has ended or this account is not an administrator. Sign in again.',
  text_required: 'A text field is empty. To discard a contribution, reject it instead.',
  text_too_short: 'A text field is too short.',
  text_too_long: 'A text field is too long.',
  type_not_supported: 'The catalog does not offer this contribution type for this topic.',
}
export const message = (e: { message?: string } | null | undefined) => MESSAGES[e?.message ?? ''] ?? `Something went wrong: ${e?.message || 'no answer from the server'}`

const STATUS_STYLE: Record<Status, string> = {
  pending: 'bg-sun text-ink', approved: 'bg-teal text-white', rejected: 'bg-clay-soft text-clay ring-1 ring-clay ring-inset',
  needs_correction: 'bg-mist text-ink ring-1 ring-field ring-inset', withdrawn: 'bg-mist text-muted',
}
export const StatusBadge = ({ status }: { status: Status }) => <span className={`inline-block rounded-sm px-2 py-0.5 text-sm font-medium whitespace-nowrap ${STATUS_STYLE[status]}`}>{STATUS_NAMES[status]}</span>

export const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }) : '–')
export const megabytes = (n: number) => n < 1024 * 1024 ? `${Math.round(n / 1024)} KB` : `${(n / 1024 / 1024).toLocaleString('en', { maximumFractionDigits: 1 })} MB`

/** Loads data for a page and keeps the last result visible while refreshing. */
export function useLoad<T>(load: () => Promise<T>, deps: DependencyList) {
  const [state, setState] = useState<{ data?: T; error?: string; busy: boolean }>({ busy: true })
  const [round, setRound] = useState(0)
  useEffect(() => {
    let current = true
    setState((s) => ({ ...s, busy: true, error: undefined }))
    load().then((data) => current && setState({ data, busy: false }), (e) => current && setState((s) => ({ ...s, busy: false, error: message(e) })))
    return () => {
      current = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, round])
  return { ...state, reload: useCallback(() => setRound((r) => r + 1), []) }
}
export function Loaded<T>({ from, children }: { from: { data?: T; error?: string; busy: boolean; reload: () => void }; children: (data: T) => ReactNode }) {
  return (
    <>
      {from.error && <Notice tone="error" action={<Button look="secondary" onClick={from.reload}>Try again</Button>}>{from.error}</Notice>}
      {from.data !== undefined ? <div aria-busy={from.busy}>{children(from.data)}</div> : !from.error && <Loading label="Loading…" />}
    </>
  )
}

export function AdminGate({ children }: { children: ReactNode }) {
  const { state, reload } = useCatalogState()
  if (state.status === 'loading') return <Loading label="Loading…" />
  if (state.status === 'error') return <Notice tone="error" action={<Button look="secondary" onClick={reload}>Try again</Button>}>The catalog could not be loaded.</Notice>
  return children
}
export const PageTitle = ({ children, aside }: { children: ReactNode; aside?: ReactNode }) => <div className="mb-6 flex flex-wrap items-center justify-between gap-3"><h1 className="text-3xl">{children}</h1>{aside}</div>

/** Text may be Arabic, Tifinagh or Latin, so each piece picks its own direction. */
export const Any = ({ children, className = '' }: { children: ReactNode; className?: string }) => <bdi dir="auto" className={className}>{children}</bdi>
export const th = 'px-3 py-2 text-start text-sm font-semibold text-ink whitespace-nowrap'
export const td = 'px-3 py-2.5 align-top'
/** Filters above a list. */
export const toolbar = 'grid gap-3 rounded-md bg-mist p-4'
export const Empty = ({ children }: { children: ReactNode }) => <p className="border-y border-line py-12 text-center text-lg text-ink">{children}</p>
