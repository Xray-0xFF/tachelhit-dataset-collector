import { Download, Pause, Play } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { formatTime } from '../lib/audio'
import { useI18n } from '../lib/i18n'

const BARS = 72

/** Loudness of each part of a recording, from 0 to 1. Null when this browser cannot decode it. */
async function readPeaks(blob: Blob): Promise<{ peaks: number[]; seconds: number } | null> {
  try {
    // A low sample rate keeps long recordings small in memory.
    const audio = await new OfflineAudioContext(1, 1, 8000).decodeAudioData(await blob.arrayBuffer())
    const data = audio.getChannelData(0)
    const size = Math.max(1, Math.floor(data.length / BARS))
    const peaks = Array.from({ length: BARS }, (_, i) => {
      let peak = 0
      for (let j = i * size; j < Math.min(data.length, (i + 1) * size); j++) peak = Math.max(peak, Math.abs(data[j]!))
      return peak
    })
    return { peaks, seconds: audio.duration }
  } catch {
    return null
  }
}

/** Plays a recording and shows its real waveform, so silence and gaps are easy to see. */
export function Player({ blob, url, seconds, admin, downloadName }: { blob: Blob; url: string; seconds: number | null; admin?: boolean; downloadName?: string }) {
  const { t } = useI18n()
  const text = admin ? { play: 'Play', pause: 'Pause', seek: 'Playback position', failed: 'This recording could not be played here.' } : { play: t('play'), pause: t('pause'), seek: t('seek'), failed: t('play_failed') }
  const audio = useRef<HTMLAudioElement>(null)
  const [playing, setPlaying] = useState(false)
  const [time, setTime] = useState(0)
  const [failed, setFailed] = useState(false)
  const [wave, setWave] = useState<Awaited<ReturnType<typeof readPeaks>>>(null)
  useEffect(() => {
    let current = true
    setWave(null)
    setTime(0)
    setFailed(false)
    void readPeaks(blob).then((w) => current && setWave(w))
    return () => {
      current = false
    }
  }, [blob])
  // Fresh browser recordings do not state their own length.
  const total = seconds ?? wave?.seconds ?? 0
  const done = total ? Math.min(1, time / total) : 0
  const loudest = Math.max(0.05, ...(wave?.peaks ?? []))
  return (
    <div>
      <div dir="ltr" className="flex items-center gap-3">
        <audio ref={audio} src={url} preload="auto" className="hidden" onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => { setPlaying(false); setTime(0) }}
          onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)} onError={() => setFailed(true)} />
        <button type="button" aria-label={playing ? text.pause : text.play} disabled={failed} onClick={() => playing ? audio.current?.pause() : void audio.current?.play().catch(() => setFailed(true))}
          className="grid size-12 shrink-0 place-items-center rounded-md bg-teal text-white transition-colors hover:bg-teal-dark disabled:opacity-55">
          {playing ? <Pause aria-hidden className="size-5 fill-current" /> : <Play aria-hidden className="size-5 fill-current" />}
        </button>
        <div className="relative h-12 min-w-0 flex-1 rounded-sm has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-teal">
          <div aria-hidden className="flex h-full items-center gap-px">
            {Array.from({ length: BARS }, (_, i) => (
              <span key={i} className={`min-w-0 flex-1 ${i / BARS < done ? 'bg-teal' : 'bg-field/60'}`} style={{ height: wave ? `${Math.max(5, (wave.peaks[i]! / loudest) * 100)}%` : '3px' }} />
            ))}
          </div>
          <input type="range" aria-label={text.seek} aria-valuetext={formatTime(time)} min={0} max={total || 1} step={0.1} value={Math.min(time, total || 1)} disabled={!total || failed}
            onChange={(e) => { if (audio.current) audio.current.currentTime = e.target.valueAsNumber; setTime(e.target.valueAsNumber) }} className="absolute inset-0 size-full cursor-pointer opacity-0" />
        </div>
        <span className="nums shrink-0 text-sm font-medium text-ink">{playing || time > 0 ? formatTime(time) : formatTime(total)}</span>
      </div>
      {failed && <p role="alert" className="mt-2 text-sm font-medium text-clay">{text.failed}</p>}
      {admin && (
        <div className="mt-2 flex flex-wrap items-center gap-x-4 text-sm">
          <label className="flex min-h-9 items-center gap-2 text-muted">Speed
            <select defaultValue="1" onChange={(e) => { if (audio.current) audio.current.playbackRate = Number(e.target.value) }} className="min-h-8 rounded-md border border-line bg-white px-1.5 text-ink">
              {['0.5', '0.75', '1', '1.25', '1.5', '2'].map((v) => <option key={v} value={v}>{v}×</option>)}
            </select>
          </label>
          {downloadName && <a href={url} download={downloadName} className="link inline-flex min-h-9 items-center gap-1.5"><Download aria-hidden className="size-4" />Download original</a>}
        </div>
      )}
    </div>
  )
}
