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

export function Box({ letter, state, fill = null, title }: { letter: string; state: BoxState; fill?: number | null; title?: string }) {
  const look = { none: 'border-field bg-white text-muted', some: 'border-teal bg-teal-soft text-teal-dark', done: 'border-teal bg-teal text-white' }[state]
  return (
    <span title={title} className={`relative grid size-7 place-items-center overflow-hidden rounded-[3px] border-[1.5px] text-sm font-medium leading-none ${look}`}>
      {state === 'some' && fill !== null && <span aria-hidden className="absolute inset-x-0 bottom-0 bg-teal/25" style={{ height: `${fill * 100}%` }} />}
      <span className="relative">{state === 'done' ? <Check aria-hidden className="size-4" /> : letter}</span>
    </span>
  )
}

/** The catalog's printed A/B/C tick-boxes, filled from real records. */
export function ProgressBoxes({ topic }: { topic: Topic }) {
  const { progress } = useCatalog()
  const { t } = useI18n()
  return (
    <span className="flex shrink-0 gap-1.5">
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
