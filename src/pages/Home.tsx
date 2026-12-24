import { ArrowRight, Shuffle } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { IntroVideo } from '../components/IntroVideo'
import { Box } from '../components/ProgressBoxes'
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
  const firstType = CATALOG_TYPES.find((x) => supports(topic, x))

  return (
    <>
      <div className="grid items-start gap-8 lg:grid-cols-[1fr_24rem] lg:gap-12">
        <section>
          <h1 className="text-3xl sm:text-4xl">{t('home_title')}</h1>
          <p className="mt-4 max-w-prose text-lg">{t('home_intro')}</p>
          <ButtonLink to="/catalog" className="mt-6 min-h-13 px-6">{t('contribute')}</ButtonLink>
          <form role="search" className="mt-8 max-w-lg" onSubmit={(e) => {
            e.preventDefault()
            navigate(`/catalog?${new URLSearchParams({ q: String(new FormData(e.currentTarget).get('q') ?? '') })}`)
          }}>
            <label htmlFor="home-search" className="mb-1.5 block font-medium text-ink">{t('search_label')}</label>
            <div className="flex gap-2">
              <input id="home-search" name="q" type="search" dir="auto" placeholder={t('search_hint')} className="field min-h-11 rtl:placeholder:text-right" />
              <Button type="submit" look="secondary">{t('search')}</Button>
            </div>
          </form>
        </section>

        <section aria-labelledby="suggested" className="rounded-lg bg-ink p-5 text-white sm:p-6">
          <h2 id="suggested" className="text-sm font-normal text-white/80!">{t('try_this')}</h2>
          <div aria-live="polite">
            <p className="mt-3 flex flex-wrap items-baseline gap-x-2.5 text-white/85"><span className="nums font-medium" dir="ltr">{topic.topic_id}</span>{categoryName(category, lang)}</p>
            <Ar as="p" className="mt-1 text-2xl font-semibold leading-snug">{topic.title_ar}</Ar>
            {topic.opening_question_ar && <Ar as="p" className="mt-3 border-s-2 border-white/40 ps-3 text-lg text-white/90">{topic.opening_question_ar}</Ar>}
          </div>
          <div className="mt-6 flex flex-wrap gap-2">
            {firstType && <ButtonLink to={`/catalog/${topic.topic_id}`} className="bg-white! text-ink! hover:bg-teal-soft!">{t('answer_this')}</ButtonLink>}
            <Button look="quiet" className="text-white! hover:underline" onClick={() => setTopic(pickTopic(topics, received, topic.topic_id))}><Shuffle aria-hidden className="size-4" />{t('another')}</Button>
          </div>
        </section>
      </div>

      {settings.intro_video_id && <IntroVideo id={settings.intro_video_id} />}

      <section className="mt-14">
        <h2 className="mb-5 text-xl">{t('ways_title')}</h2>
        <ul className="grid gap-x-8 gap-y-5 sm:grid-cols-3">
          {CATALOG_TYPES.map((x) => (
            <li key={x} className="flex gap-3">
              <span aria-hidden className="mt-0.5"><Box letter={t(`letter_${x}`)} state="some" /></span>
              <div><h3 className="font-medium">{t(`type_${x}`)}</h3><p>{t(`desc_${x}`)}</p></div>
            </li>
          ))}
        </ul>
        <p className="mt-6">{t('also_translate')} <Link to="/translate" className="font-medium text-teal-dark underline underline-offset-4">{t('translate_cta')}</Link></p>
      </section>

      <section className="mt-14">
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-xl">{t('categories_title')}</h2>
          <p className="text-muted">{t('counts', { c: categories.length, t: topics.length })}</p>
        </div>
        <ul className="border-t border-ink sm:columns-2 sm:gap-10">
          {categories.map((c) => (
            <li key={c.id} className="break-inside-avoid border-b border-line">
              <Link to={`/catalog?category=${c.id}`} className="group flex min-h-11 items-center gap-3 py-2 text-ink">
                <span className="nums font-semibold text-teal" dir="ltr">{c.id}</span>
                <span className="group-hover:underline group-hover:underline-offset-4">{categoryName(c, lang)}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section className="mt-14 rounded-lg bg-mist p-5 sm:p-7">
        <h2 className="mb-3 text-xl">{t('privacy_title')}</h2>
        <ul className="list-disc space-y-1.5 ps-5 marker:text-teal">
          <li>{t('privacy_1')}</li><li>{t('privacy_2')}</li><li>{t('privacy_3')}</li>
        </ul>
        <Link to="/data-use" className="mt-4 inline-flex min-h-11 items-center gap-2 font-medium text-teal-dark underline underline-offset-4">{t('read_policy')}<ArrowRight aria-hidden className="size-4 rtl:-scale-x-100" /></Link>
      </section>
    </>
  )
}
