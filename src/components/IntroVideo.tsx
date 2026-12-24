import { Play } from 'lucide-react'
import { useState } from 'react'
import { useI18n } from '../lib/i18n'

/** Contacts YouTube only after the visitor presses play. */
export function IntroVideo({ id }: { id: string }) {
  const { lang, t } = useI18n()
  const [playing, setPlaying] = useState(false)
  return (
    <section aria-labelledby="video" className="mt-14">
      <h2 id="video" className="mb-4 text-xl">{t('video_title')}</h2>
      <div className="aspect-video overflow-hidden rounded-lg bg-ink">
        {playing ? (
          // YouTube refuses to play without a referrer, which the site otherwise withholds.
          <iframe className="size-full" src={`https://www.youtube-nocookie.com/embed/${id}?autoplay=1&playsinline=1&rel=0&hl=${lang}`} title={t('video_title')}
            allow="autoplay; encrypted-media; fullscreen; picture-in-picture" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />
        ) : (
          <button type="button" onClick={() => setPlaying(true)} className="group grid size-full place-content-center justify-items-center gap-4 text-lg font-medium text-white focus-visible:-outline-offset-4 focus-visible:outline-white">
            <span className="grid size-18 place-items-center rounded-full bg-teal transition-colors group-hover:bg-teal-dark sm:size-22"><Play aria-hidden className="size-8 fill-current" /></span>
            {t('video_play')}
          </button>
        )}
      </div>
      <p className="mt-2 text-sm text-muted">{t('video_note')} <a href={`https://www.youtube.com/watch?v=${id}`} target="_blank" rel="noreferrer" className="text-teal-dark underline underline-offset-4">{t('video_open')}</a></p>
    </section>
  )
}
