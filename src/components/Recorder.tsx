import { Mic, RotateCcw, Square, Trash2, Upload } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { AUDIO_ACCEPT, formatTime, makeClip, recordingFormat, type Clip } from '../lib/audio'
import { useI18n } from '../lib/i18n'
import type { StringKey } from '../lib/strings'
import { Button, Notice } from './ui'

const BARS = 28

export function Recorder({ clip, onChange, maxSeconds, label, compact }: { clip: Clip | null; onChange: (c: Clip | null) => void; maxSeconds: number; label: string; compact?: boolean }) {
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
      <Button look={format ? 'quiet' : 'secondary'} onClick={() => fileRef.current?.click()}>
        <Upload aria-hidden className="size-4" /> {t('or_upload')}
      </Button>
    </>
  )

  if (clip) {
    return (
      <div role="group" aria-label={label} className="rounded-lg border border-line p-4">
        <p className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
          <span className="font-medium text-ink">{clip.filename ? <bdi>{clip.filename}</bdi> : t('your_recording')}</span>
          {clip.seconds !== null && <span className="nums text-muted" dir="ltr">{formatTime(clip.seconds)}</span>}
        </p>
        <audio controls src={clip.url} className="w-full" />
        {clip.quiet ? <div className="mt-3"><Notice tone="warning">{t('too_quiet')}</Notice></div> : <p className="mt-2 text-sm text-muted">{t('listen_first')}</p>}
        <div className="mt-3 flex flex-wrap gap-2">
          {format && <Button look="secondary" onClick={() => { discard(); void start() }}><RotateCcw aria-hidden className="size-4" /> {t('record_again')}</Button>}
          <Button look="quiet" onClick={discard}><Trash2 aria-hidden className="size-4" /> {t('delete')}</Button>
        </div>
      </div>
    )
  }

  if (phase === 'recording') {
    return (
      <div role="group" aria-label={label} className="rounded-lg border-2 border-clay p-4 text-center">
        <p className="flex items-center justify-center gap-3 text-clay">
          <span role="status" className="flex items-center gap-2 font-medium"><span aria-hidden className="size-2.5 animate-pulse rounded-full bg-clay" />{t('recording')}</span>
          <span className="nums text-xl font-medium" dir="ltr" data-testid="timer">{formatTime(seconds)}</span>
        </p>
        <div aria-hidden dir="ltr" className="my-4 flex h-12 items-center justify-center gap-1">
          {Array.from({ length: BARS }, (_, i) => levels[levels.length - BARS + i] ?? 0).map((v, i) => (
            <span key={i} className="w-1.5 rounded-full bg-clay" style={{ height: `${Math.max(8, Math.min(100, Math.sqrt(v) * 120))}%` }} />
          ))}
        </div>
        <Button className="bg-clay! hover:bg-ink!" onClick={() => stopRef.current?.()}><Square aria-hidden className="size-4 fill-current" /> {t('record_stop')}</Button>
      </div>
    )
  }

  return (
    <div role="group" aria-label={label}>
      {!compact && format && <p className="mb-3 text-sm text-muted">{t('record_help')}</p>}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        {format && (
          <Button look={compact ? 'secondary' : 'primary'} className={compact ? '' : 'min-h-13! px-6'} busy={phase === 'starting'} onClick={() => void start()}>
            <Mic aria-hidden className="size-5" /> {t('record_start')}
          </Button>
        )}
        {pickFile}
      </div>
      {!compact && <p className="mt-2 text-sm text-muted">{format && <>{t('mic_note')} {t('max_length', { m: formatTime(maxSeconds) })}. </>}{t('upload_formats')}.</p>}
      {!format && <div className="mt-3"><Notice tone="warning">{t('mic_unsupported')}</Notice></div>}
      {problem && <div className="mt-3"><Notice tone="error">{t(problem)}</Notice></div>}
    </div>
  )
}
