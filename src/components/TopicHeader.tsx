import { Link } from 'react-router'
import { categoryName, useCatalog } from '../lib/catalog'
import { useI18n } from '../lib/i18n'
import type { Topic } from '../lib/types'
import { Ar } from './ui'

export function TopicHeader({ topic, short }: { topic: Topic; short?: boolean }) {
  const { lang, t } = useI18n()
  const { categoryById } = useCatalog()
  const c = categoryById.get(topic.category_id)!
  return (
    <header className="mb-8">
      <p className="flex flex-wrap items-center gap-x-3">
        <span className="nums font-semibold text-teal" dir="ltr">{topic.topic_id}</span>
        <Link to={`/catalog?category=${c.id}`} className="inline-flex min-h-11 items-center underline underline-offset-4">{categoryName(c, lang)}</Link>
      </p>
      <h1 className={short ? 'text-xl sm:text-2xl' : 'text-2xl sm:text-3xl'}><Ar>{topic.title_ar}</Ar></h1>
      {topic.opening_question_ar && (
        <div className="mt-4 border-s-3 border-teal ps-4">
          <p className="text-sm font-medium text-teal-dark">{t('opening_question')}</p>
          <p className="text-lg text-ink"><Ar>{topic.opening_question_ar}</Ar></p>
        </div>
      )}
    </header>
  )
}
