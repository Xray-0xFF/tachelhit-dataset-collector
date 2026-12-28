import { Mic, RotateCcw, Square, Trash2, Upload } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { AUDIO_ACCEPT, formatTime, makeClip, recordingFormat, type Clip } from '../lib/audio'
import { useI18n } from '../lib/i18n'
import type { StringKey } from '../lib/strings'
import { Player } from './Player'
import { Button, Notice } from './ui'

const BARS = 36

export function Recorder({ clip, onChange, maxSeconds, label, compact, brief }: { clip: Clip | null; onChange: (c: Clip | null) => void; maxSeconds: number; label: string; compact?: boolean; /** Leaves out the advice already given above. */ brief?: boolean }) {
  const { t } = useI18n()
  const [phase, setPhase] = useState<'idle' | 'starting' | 'recording'>('idle')
  const [seconds, setSeconds] = useState(0)
  const [levels, setLevels] = useState<number[]>([])
  const [problem, setProblem] = useState<StringKey | null>(null)
  const stopRef = useRef<(() => void) | null>(null)
  const discardRef = useRef(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const format = recordingFormat()

  useEffect(() => {
    discardRef.current = false
    return () => {
      discardRef.current = true
      stopRef.current?.()
    }
  }, [])
  const discard = () => {
    if (clip) URL.revokeObjectURL(clip.url)
    onChange(null)
  }

  const accept = useCallback(async (blob: Blob, name: string | null, length: number | null, quiet = false) => {
    const result = await makeClip(blob, name, length, quiet)
    if (typeof result === 'string') setProblem(result)
    else if (!discardRef.current) onChange(result)
  }, [onChange])

  async function start() {
    setProblem(null)
    setPhase('starting')
    let stream: MediaStream
    try {
      // Voice-call processing is off: the dataset should keep the natural sound.
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } })
    } catch (e) {
      setProblem(e instanceof DOMException && e.name === 'NotFoundError' ? 'mic_missing' : 'mic_denied')
      setPhase('idle')
      return
    }
    const release = () => stream.getTracks().forEach((track) => track.stop())
    if (discardRef.current) return release()

    let recorder: MediaRecorder
    try {
      recorder = new MediaRecorder(stream, { mimeType: format!, audioBitsPerSecond: 96000 })
    } catch {
      release()
      setProblem('mic_unsupported')
      setPhase('idle')
      return
    }
    const context = new AudioContext()
    const analyser = context.createAnalyser()
    // Long enough to cover the time between two readings, so no sound is missed.
    analyser.fftSize = 8192
    const source = context.createMediaStreamSource(stream)
    source.connect(analyser)
    const samples = new Float32Array(analyser.fftSize)
    const chunks: Blob[] = []
    const startedAt = performance.now()
    let loudest = 0

    const timer = setInterval(() => {
      analyser.getFloatTimeDomainData(samples)
      const peak = samples.reduce((m, v) => Math.max(m, Math.abs(v)), 0)
      loudest = Math.max(loudest, peak)
      const elapsed = (performance.now() - startedAt) / 1000
      setSeconds(elapsed)
      setLevels((old) => [...old.slice(1 - BARS), peak])
      if (elapsed >= maxSeconds) recorder.stop()
    }, 100)
    recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data)
    recorder.onstop = () => {
      clearInterval(timer)
      source.disconnect()
      release()
      const heard = context.state === 'running'
      void context.close()
      stopRef.current = null
      if (discardRef.current) return
      setPhase('idle')
      void accept(new Blob(chunks, { type: recorder.mimeType }), null, (performance.now() - startedAt) / 1000, heard && loudest < 0.015)
    }
    // An unplugged microphone or a phone call ends the track.
    stream.getAudioTracks()[0]!.onended = () => recorder.state !== 'inactive' && recorder.stop()
    stopRef.current = () => recorder.state !== 'inactive' && recorder.stop()
    setSeconds(0)
    setLevels([])
    recorder.start(1000)
    setPhase('recording')
  }

  const pickFile = (
    <>
      <input ref={fileRef} type="file" accept={AUDIO_ACCEPT} className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = ''
          setProblem(null)
          if (file) void accept(file, file.name, null)
        }} />
      <Button look={compact ? (format ? 'quiet' : 'secondary') : 'light'} onClick={() => fileRef.current?.click()}>
        <Upload aria-hidden className="size-4" /> {t('or_upload')}
      </Button>
    </>
  )

  if (clip) {
    return (
      <div role="group" aria-label={label} className="rounded-md border-2 border-teal p-4 sm:p-5">
        <p className="mb-3 font-semibold text-ink">{clip.filename ? <bdi className="break-all">{clip.filename}</bdi> : t('your_recording')}</p>
        <Player blob={clip.blob} url={clip.url} seconds={clip.seconds} />
        {clip.quiet ? <div className="mt-4"><Notice tone="warning">{t('too_quiet')}</Notice></div> : <p className="mt-3 text-sm text-muted">{t('listen_first')}</p>}
        <div className="mt-3 flex flex-wrap gap-2">
          {format && <Button look="secondary" onClick={() => { discard(); void start() }}><RotateCcw aria-hidden className="size-4" /> {t('record_again')}</Button>}
          <Button look="quiet" onClick={discard}><Trash2 aria-hidden className="size-4" /> {t('delete')}</Button>
        </div>
      </div>
    )
  }

  // The panel keeps its size when recording starts, so the button to stop is where the button to start was.
  const panel = `on-dark grid ${brief ? 'min-h-52' : 'min-h-64'} content-center justify-items-center gap-4 rounded-md p-5 text-center text-white`
  if (phase === 'recording') {
    return (
      <div role="group" aria-label={label} className={`${panel} bg-clay`}>
        <p className="flex items-center justify-center gap-4">
          <span role="status" className="flex items-center gap-2 font-medium"><span aria-hidden className="size-2.5 animate-pulse rounded-full bg-white" />{t('recording')}</span>
          <span className="nums text-3xl leading-none font-semibold" dir="ltr" data-testid="timer">{formatTime(seconds)}</span>
        </p>
        <div aria-hidden dir="ltr" className="flex h-16 w-full max-w-md items-center justify-center gap-1">
          {Array.from({ length: BARS }, (_, i) => levels[levels.length - BARS + i] ?? 0).map((v, i) => (
            <span key={i} className="flex-1 bg-white" style={{ height: `${Math.max(4, Math.min(100, Math.sqrt(v) * 120))}%` }} />
          ))}
        </div>
        <Button className="min-h-14 bg-white! px-7 text-lg text-clay-dark! hover:bg-clay-soft!" onClick={() => stopRef.current?.()}><Square aria-hidden className="size-5 fill-current" /> {t('record_stop')}</Button>
      </div>
    )
  }

  const problems = (
    <>
      {!format && <div className="mt-3"><Notice tone="warning">{t('mic_unsupported')}</Notice></div>}
      {problem && <div className="mt-3"><Notice tone="error">{t(problem)}</Notice></div>}
    </>
  )
  if (compact) {
    return (
      <div role="group" aria-label={label}>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          {format && <Button look="secondary" busy={phase === 'starting'} onClick={() => void start()}><Mic aria-hidden className="size-5 text-clay" /> {t('record_start')}</Button>}
          {pickFile}
        </div>
        {problems}
      </div>
    )
  }
  return (
    <div>
      {format && !brief && <p className="mb-3">{t('record_help')}</p>}
      <div role="group" aria-label={label} className={`${panel} bg-ink`}>
        {format && (
          <Button className="min-h-16 bg-white! px-7 text-lg text-ink! hover:bg-sun!" busy={phase === 'starting'} onClick={() => void start()}>
            {phase !== 'starting' && <Mic aria-hidden className="size-6 text-clay" />} {t('record_start')}
          </Button>
        )}
        {pickFile}
        {!brief && <p className="text-sm text-white/80">{format && <>{t('mic_note')} {t('max_length', { m: formatTime(maxSeconds) })}.<br /></>}{t('upload_formats')}.</p>}
      </div>
      {problems}
    </div>
  )
}
