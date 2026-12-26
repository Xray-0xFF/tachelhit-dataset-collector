import { useState } from 'react'
import { Link } from 'react-router'
import { Button, ButtonLink, Notice } from '../components/ui'
import { formatTime } from '../lib/audio'
import { supabase } from '../lib/supabase'
import type { SubmissionListRow } from '../lib/types'
import { Any, Empty, Loaded, PageTitle, StatusBadge, TYPE_NAMES, megabytes, message, useLoad, when } from './shared'

type Stats = Record<'total' | 'pending' | 'approved' | 'rejected' | 'needs_correction' | 'withdrawn' | 'audio' | 'audio_bytes' | 'audio_seconds' |
  'question_answers' | 'translations' | 'contributors' | 'categories' | 'topics' | 'unfinished' | 'files_to_delete', number>

export function Overview() {
  const page = useLoad(async () => {
    const [stats, recent] = await Promise.all([
      supabase.rpc('admin_stats'),
      supabase.from('submission_list').select('*').neq('status', 'withdrawn').order('submitted_at', { ascending: false }).limit(8),
    ])
    if (stats.error || recent.error) throw stats.error ?? recent.error
    return { stats: stats.data as Stats, recent: recent.data as SubmissionListRow[] }
  }, [])
  return (
    <>
      <PageTitle>Overview</PageTitle>
      <Loaded from={page}>
        {({ stats: s, recent }) => (
          <div className="grid gap-8">
            {(s.files_to_delete > 0 || s.unfinished > 0) && <Cleanup stats={s} onDone={page.reload} />}
            <ReviewStatus s={s} />
            <dl className="grid grid-cols-2 gap-x-8 gap-y-4 sm:grid-cols-4">
              {([
                ['Audio recordings', s.audio], ['Recorded time', formatTime(Number(s.audio_seconds))], ['Audio storage used', megabytes(Number(s.audio_bytes))],
                ['Question-answer pairs', s.question_answers], ['Translation pairs', s.translations], ['Contributors (devices)', s.contributors],
                ['Withdrawn', s.withdrawn], ['Catalog', `${s.categories} categories, ${s.topics} topics`],
              ] as const).map(([label, v]) => <div key={label} className="border-t border-line pt-2"><dt className="text-sm text-muted">{label}</dt><dd className="nums text-lg font-semibold text-ink">{v}</dd></div>)}
            </dl>
            <section>
              <div className="mb-2 flex items-center justify-between"><h2 className="text-xl">Recent contributions</h2><Link to="/admin/submissions" className="link inline-flex min-h-11 items-center">All submissions</Link></div>
              {!recent.length ? <Empty>No contributions yet. Share the website link to start collecting.</Empty> : (
                <ul className="border-t-2 border-ink">
                  {recent.map((r) => (
                    <li key={r.id} className="border-b border-line">
                      <Link to={`/admin/submissions/${r.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-3 transition-colors hover:bg-sun-soft">
                        <span className="nums font-medium text-ink">{r.record_code}</span><span>{TYPE_NAMES[r.task_type]}</span>
                        <span className="min-w-0 flex-1">{r.topic_id} <Any>{r.topic_title}</Any></span><StatusBadge status={r.status} /><span className="text-sm text-muted">{when(r.submitted_at)}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        )}
      </Loaded>
    </>
  )
}

/** The review queue comes first. The bar shows how all submissions divide. */
function ReviewStatus({ s }: { s: Stats }) {
  const parts = [
    ['Approved', s.approved, 'approved', 'bg-teal'], ['Pending review', s.pending, 'pending', 'bg-sun'],
    ['Needs correction', s.needs_correction, 'needs_correction', 'bg-field'], ['Rejected', s.rejected, 'rejected', 'bg-clay'],
  ] as const
  return (
    <section aria-label="Review status" className="grid gap-px overflow-hidden rounded-md border border-line bg-line lg:grid-cols-[19rem_minmax(0,1fr)]">
      <div className={`on-sun grid content-between gap-5 p-5 text-ink sm:p-6 ${s.pending ? 'bg-sun' : 'bg-teal-soft'}`}>
        <p><span className="nums block text-6xl leading-none font-bold">{s.pending}</span><span className="mt-2 block text-lg font-medium">{s.pending ? 'waiting for your review' : 'Nothing is waiting for review'}</span></p>
        {s.pending > 0 && <ButtonLink look="ink" className="justify-self-start px-6" to="/admin/submissions?status=pending&sort=submitted_at&dir=asc">Review pending</ButtonLink>}
      </div>
      <div className="bg-white p-5 sm:p-6">
        <p className="flex items-baseline justify-between gap-4"><span className="font-semibold text-ink">Submissions</span><Link to="/admin/submissions" className="nums text-2xl font-bold text-ink hover:underline" data-stat="Submissions">{s.total}</Link></p>
        <div aria-hidden className="mt-3 flex h-5 gap-0.5 bg-mist">{parts.filter(([, n]) => n > 0).map(([label, n, , color]) => <span key={label} className={`min-w-1 ${color}`} style={{ flexGrow: n }} />)}</div>
        <ul className="mt-3 grid gap-x-8 sm:grid-cols-2">
          {parts.map(([label, n, status, color]) => (
            <li key={label} className="border-b border-line"><Link to={`/admin/submissions?status=${status}`} className="flex min-h-11 items-center gap-2.5 text-ink hover:underline"><span aria-hidden className={`size-3 ${color}`} />{label}<span className="nums ms-auto text-lg font-semibold" data-stat={label}>{n}</span></Link></li>
          ))}
        </ul>
      </div>
    </section>
  )
}

/** Deletes the audio files of withdrawn, deleted and abandoned submissions. */
export async function purgeFiles(): Promise<number> {
  const queued = await supabase.rpc('queue_unfinished_uploads')
  if (queued.error) throw queued.error
  for (;;) {
    const { data, error } = await supabase.from('storage_deletion_queue').select('storage_path').limit(100)
    if (error) throw error
    if (!data.length) return 0
    const removed = await supabase.storage.from('recordings').remove(data.map((x) => x.storage_path))
    if (removed.error) throw removed.error
    const left = await supabase.rpc('confirm_files_deleted')
    if (left.error) throw left.error
    // Stops if storage reports success but the files are still there.
    if (left.data === 0 || data.length < 100) return left.data
  }
}

function Cleanup({ stats, onDone }: { stats: Stats; onDone: () => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const parts = [stats.files_to_delete && `${stats.files_to_delete} audio file(s) from withdrawn or deleted contributions`, stats.unfinished && `${stats.unfinished} upload(s) that were never completed`].filter(Boolean)
  return (
    <Notice tone={error ? 'error' : 'warning'} action={
      <Button look="secondary" busy={busy} onClick={async () => {
        setBusy(true)
        setError(null)
        try {
          const left = await purgeFiles()
          if (left) setError(`${left} file(s) could not be deleted. Try again.`)
          else onDone()
        } catch (e) {
          setError(message(e as Error))
        }
        setBusy(false)
      }}>Delete permanently</Button>}>
      {error ?? `Waiting to be erased from storage: ${parts.join(' and ')}.`}
    </Notice>
  )
}
