import { Check } from 'lucide-react'
import { progressKey, supports, useCatalog } from '../lib/catalog'
import { useI18n } from '../lib/i18n'
import { CATALOG_TYPES, type Progress, type Topic } from '../lib/types'

export type BoxState = 'none' | 'some' | 'done'
export function boxState(p: Progress | undefined): BoxState {
  if (!p || p.received === 0) return 'none'
  return p.target !== null && p.approved >= p.target ? 'done' : 'some'
}
/** Share of the target that is approved. Null when no target has been set. */
export const share = (p: Progress | undefined) => (p?.target ? Math.min(1, p.approved / p.target) : null)

export function Box({ letter, state, fill = null, title, large }: { letter: string; state: BoxState; fill?: number | null; title?: string; large?: boolean }) {
  const look = { none: 'border-field bg-white text-muted', some: 'border-teal bg-teal-soft text-teal-dark', done: 'border-teal bg-teal text-white' }[state]
  return (
    <span title={title} className={`relative grid place-items-center overflow-hidden rounded-sm border-[1.5px] font-semibold leading-none ${large ? 'size-12 text-xl' : 'size-7 text-sm'} ${look}`}>
      {state === 'some' && fill !== null && <span aria-hidden className="absolute inset-x-0 bottom-0 bg-teal-mid/50" style={{ height: `${fill * 100}%` }} />}
      <span className="relative">{state === 'done' ? <Check aria-hidden className={large ? 'size-6' : 'size-4'} /> : letter}</span>
    </span>
  )
}

/** The catalog's printed A/B/C tick-boxes, filled from real records. */
export function ProgressBoxes({ topic }: { topic: Topic }) {
  const { progress } = useCatalog()
  const { t } = useI18n()
  return (
    <span className="flex shrink-0 gap-1">
      {CATALOG_TYPES.map((type) => {
        if (!supports(topic, type)) return <span key={type} className="size-7" />
        const p = progress.get(progressKey(topic.topic_id, type))
        const state = boxState(p)
        const label = `${t(`type_${type}`)}: ${t(({ none: 'legend_none', some: 'legend_some', done: 'legend_done' } as const)[state])}`
        return (
          <span key={type}>
            <span aria-hidden><Box letter={t(`letter_${type}`)} state={state} fill={share(p)} title={label} /></span>
            <span className="sr-only">{label}. </span>
          </span>
        )
      })}
    </span>
  )
}

const CELL: Record<BoxState, string> = { none: 'border-field bg-white', some: 'border-teal bg-teal-mid', done: 'border-teal bg-teal' }

/** One square per topic of a category. A topic is done when every type it offers has reached its target. */
export function TopicCells({ topics }: { topics: Topic[] }) {
  const { progress } = useCatalog()
  const { t } = useI18n()
  const states = topics.map((x): BoxState => {
    const each = CATALOG_TYPES.filter((k) => supports(x, k)).map((k) => boxState(progress.get(progressKey(x.topic_id, k))))
    return each.every((s) => s === 'none') ? 'none' : each.every((s) => s === 'done') ? 'done' : 'some'
  })
  const n = states.filter((s) => s !== 'none').length
  return (
    <span className="flex items-center gap-2.5">
      <span aria-hidden className="flex gap-[3px]">{states.map((s, i) => <span key={i} className={`size-2.5 border ${CELL[s]}`} />)}</span>
      <span aria-hidden className="nums w-10 text-end text-sm text-muted" dir="ltr">{n}/{topics.length}</span>
      <span className="sr-only">{t('cat_progress', { n, t: topics.length })}</span>
    </span>
  )
}

export function CellLegend() {
  const { t } = useI18n()
  return (
    <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
      {([['none', 'legend_none'], ['some', 'legend_some'], ['done', 'legend_done']] as const).map(([s, k]) => (
        <li key={s} className="flex items-center gap-2"><span aria-hidden className={`size-3 border ${CELL[s]}`} />{t(k)}</li>
      ))}
    </ul>
  )
}
