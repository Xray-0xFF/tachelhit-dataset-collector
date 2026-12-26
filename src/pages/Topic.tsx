import { ArrowRight } from 'lucide-react'
import { Link, useParams } from 'react-router'
import { Box, boxState, share } from '../components/ProgressBoxes'
import { QuestionLayout, TopicSheet } from '../components/QuestionLayout'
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
    <QuestionLayout sheet={<TopicSheet topic={topic} />}>
      <h2 className="mb-4 text-xl">{t('choose_type')}</h2>
      <ul className="border-t-2 border-ink">
        {CATALOG_TYPES.filter((x) => supports(topic, x)).map((x) => {
          const p = progress.get(progressKey(topic.topic_id, x))
          return (
            <li key={x} className="border-b border-line">
              <Link to={`/catalog/${topic.topic_id}/${x.toLowerCase()}`} className="group flex items-center gap-4 py-5 transition-colors hover:bg-sun-soft sm:px-2">
                <span aria-hidden className="shrink-0 self-start pt-1"><Box large letter={t(`letter_${x}`)} state={boxState(p)} fill={share(p)} /></span>
                <span className="min-w-0 flex-1">
                  <span className="block text-xl font-semibold text-ink group-hover:underline group-hover:underline-offset-4">{t(`type_${x}`)}</span>
                  <span className="block">{t(`desc_${x}`)}</span>
                  <span className="nums mt-1 block text-sm text-muted">
                    {p?.received ? t('progress_counts', { a: p.approved, p: p.pending }) : t('progress_none')}
                    {p?.target ? ` · ${t('progress_target', { t: p.target, r: Math.max(0, p.target - p.approved) })}` : ''}
                  </span>
                </span>
                <ArrowRight aria-hidden className="size-5 shrink-0 text-ink rtl:-scale-x-100" />
              </Link>
            </li>
          )
        })}
      </ul>
      <p className="mt-6">{t('also_translate')} <Link to={`/translate?topic=${topic.topic_id}`} className="link">{t('translate_cta')}</Link></p>
    </QuestionLayout>
  )
}
