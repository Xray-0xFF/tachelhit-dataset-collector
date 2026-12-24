import { useState } from 'react'
import { Link } from 'react-router'
import { Button, ButtonLink, Notice } from '../components/ui'
import { formatTime } from '../lib/audio'
import { supabase } from '../lib/supabase'
import type { SubmissionListRow } from '../lib/types'
import { Any, Loaded, PageTitle, StatusBadge, TYPE_NAMES, megabytes, message, useLoad, when } from './shared'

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
            <section aria-label="Review status" className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-line bg-line sm:grid-cols-3 xl:grid-cols-5">
              {([['Submissions', s.total, ''], ['Pending review', s.pending, '?status=pending'], ['Approved', s.approved, '?status=approved'], ['Needs correction', s.needs_correction, '?status=needs_correction'], ['Rejected', s.rejected, '?status=rejected']] as const).map(([label, n, q]) => (
                <Link key={label} to={`/admin/submissions${q}`} className="bg-white p-4 hover:bg-mist"><span className="block text-sm text-muted">{label}</span><span className="nums text-3xl font-semibold text-ink" data-stat={label}>{n}</span></Link>
              ))}
            </section>
            <dl className="grid grid-cols-2 gap-x-8 gap-y-3 sm:grid-cols-3 xl:grid-cols-4">
              {([
                ['Audio recordings', s.audio], ['Recorded time', formatTime(Number(s.audio_seconds))], ['Audio storage used', megabytes(Number(s.audio_bytes))],
                ['Question-answer pairs', s.question_answers], ['Translation pairs', s.translations], ['Contributors (devices)', s.contributors],
                ['Withdrawn', s.withdrawn], ['Catalog', `${s.categories} categories, ${s.topics} topics`],
              ] as const).map(([label, v]) => <div key={label} className="border-t border-line pt-2"><dt className="text-sm text-muted">{label}</dt><dd className="nums font-medium text-ink">{v}</dd></div>)}
            </dl>
            <section>
              <div className="mb-2 flex items-center justify-between"><h2 className="text-lg">Recent contributions</h2>{s.pending > 0 && <ButtonLink to="/admin/submissions?status=pending&sort=submitted_at&dir=asc">Review pending</ButtonLink>}</div>
              {!recent.length ? <p className="rounded-lg bg-mist p-6">No contributions yet. Share the website link to start collecting.</p> : (
                <ul className="border-t border-ink">
                  {recent.map((r) => (
                    <li key={r.id} className="border-b border-line">
                      <Link to={`/admin/submissions/${r.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2.5 hover:bg-mist">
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
