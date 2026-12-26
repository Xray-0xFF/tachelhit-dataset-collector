import { Play } from 'lucide-react'
import { useState } from 'react'
import { useI18n } from '../lib/i18n'

/** Contacts YouTube only after the visitor presses play. */
export function IntroVideo({ id }: { id: string }) {
  const { lang, t } = useI18n()
  const [playing, setPlaying] = useState(false)
  return (
    <section aria-labelledby="video">
      <h2 id="video" className="mb-4 text-2xl font-bold">{t('video_title')}</h2>
      <div className="on-dark aspect-video overflow-hidden rounded-md bg-ink">
        {playing ? (
          // YouTube refuses to play without a referrer, which the site otherwise withholds.
          <iframe className="size-full" src={`https://www.youtube-nocookie.com/embed/${id}?autoplay=1&playsinline=1&rel=0&hl=${lang}`} title={t('video_title')}
            allow="autoplay; encrypted-media; fullscreen; picture-in-picture" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />
        ) : (
          <button type="button" onClick={() => setPlaying(true)} className="group flex size-full items-end p-4 text-start text-lg font-semibold text-white focus-visible:-outline-offset-4 sm:p-6 sm:text-xl">
            <span className="flex items-center gap-4"><span className="grid size-16 shrink-0 place-items-center rounded-md bg-sun text-ink transition-colors group-hover:bg-white sm:size-20"><Play aria-hidden className="size-8 fill-current" /></span>
            {t('video_play')}</span>
          </button>
        )}
      </div>
      <p className="mt-2 text-sm text-muted">{t('video_note')} <a href={`https://www.youtube.com/watch?v=${id}`} target="_blank" rel="noreferrer" className="link">{t('video_open')}</a></p>
    </section>
  )
}
