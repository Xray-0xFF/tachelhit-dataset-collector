import { ChevronRight } from 'lucide-react'
import { Link, useParams } from 'react-router'
import { Box, boxState, share } from '../components/ProgressBoxes'
import { TopicHeader } from '../components/TopicHeader'
import { progressKey, supports, useCatalog } from '../lib/catalog'
import { useI18n } from '../lib/i18n'
import { CATALOG_TYPES } from '../lib/types'
import { NotFound } from './NotFound'

export function TopicPage() {
  const { t } = useI18n()
  const { topicById, progress } = useCatalog()
  const topic = topicById.get(useParams().topicId ?? '')
  if (!topic) return <NotFound />
  return (
    <div className="mx-auto max-w-2xl">
      <TopicHeader topic={topic} />
      <h2 className="mb-3 text-lg">{t('choose_type')}</h2>
      <ul className="border-t border-ink">
        {CATALOG_TYPES.filter((x) => supports(topic, x)).map((x) => {
          const p = progress.get(progressKey(topic.topic_id, x))
          return (
            <li key={x} className="border-b border-line">
              <Link to={`/catalog/${topic.topic_id}/${x.toLowerCase()}`} className="group flex items-center gap-4 py-4 hover:bg-mist">
                <span aria-hidden className="self-start pt-0.5"><Box letter={t(`letter_${x}`)} state={boxState(p)} fill={share(p)} /></span>
                <span className="min-w-0 flex-1">
                  <span className="block text-lg font-medium text-ink group-hover:underline group-hover:underline-offset-4">{t(`type_${x}`)}</span>
                  <span className="block">{t(`desc_${x}`)}</span>
                  <span className="nums mt-1 block text-sm text-muted">
                    {p?.received ? t('progress_counts', { a: p.approved, p: p.pending }) : t('progress_none')}
                    {p?.target ? ` · ${t('progress_target', { t: p.target, r: Math.max(0, p.target - p.approved) })}` : ''}
                  </span>
                </span>
                <ChevronRight aria-hidden className="size-5 shrink-0 text-muted rtl:-scale-x-100" />
              </Link>
            </li>
          )
        })}
      </ul>
      <p className="mt-6">{t('also_translate')} <Link to={`/translate?topic=${topic.topic_id}`} className="font-medium text-teal-dark underline underline-offset-4">{t('translate_cta')}</Link></p>
    </div>
  )
}
