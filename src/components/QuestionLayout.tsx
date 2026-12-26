import { Check } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { categoryName, useCatalog } from '../lib/catalog'
import { useI18n } from '../lib/i18n'
import type { Topic } from '../lib/types'
import { Ar } from './ui'

/** The question stays in view on wide screens while the contributor records and writes. */
export function QuestionLayout({ sheet, children }: { sheet: ReactNode; children: ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-6xl lg:grid lg:grid-cols-[23rem_minmax(0,1fr)] lg:items-start lg:gap-12 lg:px-6 lg:py-10">
      <aside className="on-sun bg-sun px-4 pt-3 pb-5 text-ink sm:px-6 lg:sticky lg:top-6 lg:rounded-md lg:p-7">{sheet}</aside>
      <div className="px-4 py-6 sm:px-6 sm:py-8 lg:max-w-2xl lg:p-0">{children}</div>
    </div>
  )
}

/** `brief` leaves only the title on phones, once the question has been answered. */
export function TopicSheet({ topic, heading: Heading = 'h1', brief, children }: { topic: Topic; heading?: 'h1' | 'p'; brief?: boolean; children?: ReactNode }) {
  const { lang, t } = useI18n()
  const { categoryById } = useCatalog()
  const c = categoryById.get(topic.category_id)!
  return (
    <>
      <p className="flex flex-wrap items-center gap-x-2.5">
        <span className="nums font-bold" dir="ltr">{topic.topic_id}</span>
        <Link to={`/catalog?category=${c.id}`} className="inline-flex min-h-11 items-center underline underline-offset-4">{categoryName(c, lang)}</Link>
      </p>
      <Heading className="text-[1.7rem] leading-snug font-bold sm:text-3xl"><Ar>{topic.title_ar}</Ar></Heading>
      {topic.opening_question_ar && (
        <div className={`mt-4 border-t-2 border-ink pt-3 ${brief ? 'max-lg:hidden' : ''}`}>
          <p className="text-sm font-medium">{t('opening_question')}</p>
          <p className="text-lg leading-relaxed"><Ar>{topic.opening_question_ar}</Ar></p>
        </div>
      )}
      {children}
    </>
  )
}

/** Three boxes, like the three boxes of the catalog. */
export function Steps({ current }: { current: 1 | 2 | 3 }) {
  const { t } = useI18n()
  return (
    <ol aria-label={t('steps')} className="mb-7 grid grid-cols-3 gap-1.5">
      {([1, 2, 3] as const).map((n) => {
        const done = n < current || current === 3
        return (
          <li key={n} aria-current={n === current ? 'step' : undefined} className={`border-t-4 pt-2 text-sm leading-snug sm:text-base ${done ? 'border-teal text-teal-dark' : n === current ? 'border-ink font-semibold text-ink' : 'border-line text-muted'}`}>
            <span className="flex items-center gap-1.5">{done ? <Check aria-hidden className="size-4 shrink-0" /> : <span aria-hidden className="nums">{n}</span>}{t(`step_${n}`)}{done && <span className="sr-only">({t('step_done')})</span>}</span>
          </li>
        )
      })}
    </ol>
  )
}
