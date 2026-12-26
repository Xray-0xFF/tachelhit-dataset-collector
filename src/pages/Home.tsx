import { ArrowRight, Search, Shuffle } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { IntroVideo } from '../components/IntroVideo'
import { Box, CellLegend, TopicCells } from '../components/ProgressBoxes'
import { Ar, Button, ButtonLink } from '../components/ui'
import { categoryName, supports, useCatalog } from '../lib/catalog'
import { useI18n } from '../lib/i18n'
import { CATALOG_TYPES, type Topic } from '../lib/types'

/** Picks a random topic, preferring ones that have received nothing yet. */
export function pickTopic(topics: Topic[], received: Set<string>, not?: string): Topic {
  const fresh = topics.filter((x) => !received.has(x.topic_id) && x.topic_id !== not)
  const pool = fresh.length ? fresh : topics
  return pool[Math.floor(Math.random() * pool.length)]!
}

export function Home() {
  const { lang, t } = useI18n()
  const { categories, topics, categoryById, progress, settings } = useCatalog()
  const navigate = useNavigate()
  const received = new Set([...progress.values()].filter((p) => p.received > 0).map((p) => p.topic_id))
  const [topic, setTopic] = useState(() => pickTopic(topics, received))
  const category = categoryById.get(topic.category_id)!
  const topicsOf = useMemo(() => new Map(categories.map((c) => [c.id, topics.filter((x) => x.category_id === c.id)])), [categories, topics])
  const firstType = CATALOG_TYPES.find((x) => supports(topic, x))

  const ways = (
    <section aria-labelledby="ways">
      <h2 id="ways" className="mb-4 text-2xl font-bold">{t('ways_title')}</h2>
      <ul className={settings.intro_video_id ? 'grid gap-5' : 'grid gap-x-10 gap-y-5 md:grid-cols-3'}>
        {CATALOG_TYPES.map((x) => (
          <li key={x} className="flex gap-4">
            <span aria-hidden className="mt-1 shrink-0"><Box large letter={t(`letter_${x}`)} state="some" /></span>
            <div><h3 className="text-lg">{t(`type_${x}`)}</h3><p>{t(`desc_${x}`)}</p></div>
          </li>
        ))}
      </ul>
      <p className="mt-6">{t('also_translate')} <Link to="/translate" className="link">{t('translate_cta')}</Link></p>
    </section>
  )

  return (
    <>
      <div className="on-sun bg-sun text-ink">
        <div className="wrap grid items-center gap-8 py-8 sm:py-12 lg:grid-cols-[minmax(0,1fr)_27rem] lg:gap-16 lg:py-16">
          <section>
            <h1 className="text-[2rem] leading-tight sm:text-5xl sm:leading-tight">{t('home_title')}</h1>
            <p className="mt-4 max-w-prose text-lg">{t('home_intro')}</p>
            <ButtonLink look="ink" to="/catalog" className="mt-6 min-h-13 px-7 text-lg">{t('contribute')}</ButtonLink>
          </section>
          <section aria-labelledby="suggested" className="rounded-md bg-white p-5 sm:p-7">
            <h2 id="suggested" className="text-sm font-medium text-muted!">{t('try_this')}</h2>
            <div aria-live="polite" className="lg:min-h-44">
              <p className="mt-2 flex flex-wrap items-baseline gap-x-2.5 text-body"><span className="nums font-bold text-teal-dark" dir="ltr">{topic.topic_id}</span>{categoryName(category, lang)}</p>
              <Ar as="p" className="mt-1 text-2xl leading-snug font-bold text-ink">{topic.title_ar}</Ar>
              {topic.opening_question_ar && <Ar as="p" className="mt-3 border-t border-line pt-3 text-lg text-body">{topic.opening_question_ar}</Ar>}
            </div>
            <div className="mt-5 flex flex-wrap gap-2">
              {firstType && <ButtonLink to={`/catalog/${topic.topic_id}`} className="px-6">{t('answer_this')}</ButtonLink>}
              <Button look="quiet" onClick={() => setTopic(pickTopic(topics, received, topic.topic_id))}><Shuffle aria-hidden className="size-4" />{t('another')}</Button>
            </div>
          </section>
        </div>
      </div>

      <div className="border-b border-line">
        <form role="search" className="wrap flex flex-wrap items-center gap-x-5 gap-y-1.5 py-5" onSubmit={(e) => {
          e.preventDefault()
          navigate(`/catalog?${new URLSearchParams({ q: String(new FormData(e.currentTarget).get('q') ?? '') })}`)
        }}>
          <label htmlFor="home-search" className="text-lg font-semibold text-ink">{t('search_label')}</label>
          <div className="flex flex-1 basis-72 gap-2">
            <input id="home-search" name="q" type="search" dir="auto" placeholder={t('search_hint')} className="field min-h-12 rtl:placeholder:text-right" />
            <Button type="submit" look="secondary" className="shrink-0"><Search aria-hidden className="size-4" />{t('search')}</Button>
          </div>
        </form>
      </div>

      <div className={`wrap mt-12 ${settings.intro_video_id ? 'grid gap-12 lg:grid-cols-[minmax(0,1fr)_22rem]' : ''}`}>
        {settings.intro_video_id && <IntroVideo id={settings.intro_video_id} />}
        {ways}
      </div>

      <section aria-labelledby="categories" className="wrap mt-16">
        <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
          <h2 id="categories" className="text-2xl font-bold">{t('categories_title')}</h2>
          <p className="text-muted">{t('counts', { c: categories.length, t: topics.length })}</p>
        </div>
        <div className="mt-2 mb-5"><CellLegend /></div>
        <ul className="border-t-2 border-ink lg:columns-2 lg:gap-12">
          {categories.map((c) => (
            <li key={c.id} className="break-inside-avoid border-b border-line">
              <Link to={`/catalog?category=${c.id}`} className="group flex min-h-13 items-center gap-3 py-2 text-ink hover:bg-mist">
                <span className="nums w-7 shrink-0 self-start font-bold sm:self-center text-teal-dark" dir="ltr">{c.id}</span>
                <span className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-4 gap-y-0.5">
                  <span className="font-medium group-hover:underline group-hover:underline-offset-4">{categoryName(c, lang)}</span>
                  <TopicCells topics={topicsOf.get(c.id)!} />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="privacy" className="mt-16 bg-teal-soft">
        <div className="wrap grid gap-x-12 gap-y-4 py-10 lg:grid-cols-[22rem_minmax(0,1fr)]">
          <h2 id="privacy" className="text-2xl font-bold">{t('privacy_title')}</h2>
          <div>
            <ul className="divide-y divide-teal-mid border-y border-teal-mid text-lg text-ink">
              {(['privacy_1', 'privacy_2', 'privacy_3'] as const).map((k) => <li key={k} className="py-3">{t(k)}</li>)}
            </ul>
            <Link to="/data-use" className="link mt-3 inline-flex min-h-11 items-center gap-2">{t('read_policy')}<ArrowRight aria-hidden className="size-4 rtl:-scale-x-100" /></Link>
          </div>
        </div>
      </section>
    </>
  )
}
