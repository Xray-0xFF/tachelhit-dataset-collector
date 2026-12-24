export const MAX_AUDIO_BYTES = 25 * 1024 * 1024
export const AUDIO_ACCEPT = 'audio/*,.wav,.mp3,.m4a,.webm,.ogg,.opus'

export type AudioMime = 'audio/webm' | 'audio/mp4' | 'audio/mpeg' | 'audio/wav' | 'audio/ogg'
export interface Clip { blob: Blob; mime: AudioMime; seconds: number | null; filename: string | null; url: string; quiet: boolean }

/** Identifies audio by its first bytes. File names and browser labels can be wrong. */
export function sniffAudio(b: Uint8Array): AudioMime | null {
  const text = (from: number, to: number) => String.fromCharCode(...b.slice(from, to))
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return 'audio/webm'
  if (text(4, 8) === 'ftyp') return 'audio/mp4'
  if (text(0, 4) === 'RIFF' && text(8, 12) === 'WAVE') return 'audio/wav'
  if (text(0, 4) === 'OggS') return 'audio/ogg'
  if (text(0, 3) === 'ID3') return 'audio/mpeg'
  // MPEG frame header. The layer bits exclude raw AAC, which starts the same way.
  if (b[0] === 0xff && ((b[1] ?? 0) & 0xe0) === 0xe0 && ((b[1] ?? 0) & 0x06) !== 0) return 'audio/mpeg'
  return null
}

export const sniffBlob = async (blob: Blob) => sniffAudio(new Uint8Array(await blob.slice(0, 16).arrayBuffer()))

export type ClipError = 'file_type_bad' | 'file_too_big' | 'file_empty'

export async function makeClip(blob: Blob, filename: string | null, seconds: number | null, quiet = false): Promise<Clip | ClipError> {
  if (blob.size > MAX_AUDIO_BYTES) return 'file_too_big'
  if (blob.size < 1000) return 'file_empty'
  const mime = await sniffBlob(blob)
  if (!mime || (filename && blob.type.startsWith('video/'))) return 'file_type_bad'
  // Same bytes, correct label.
  const typed = new Blob([blob], { type: mime })
  const url = URL.createObjectURL(typed)
  return { blob: typed, mime, seconds: seconds ?? (await readDuration(url)), filename, url, quiet }
}

function readDuration(url: string): Promise<number | null> {
  return new Promise((resolve) => {
    const el = new Audio()
    const finish = (v: number | null) => {
      clearTimeout(timer)
      resolve(v)
    }
    const timer = setTimeout(() => finish(null), 4000)
    el.preload = 'metadata'
    el.onloadedmetadata = () => finish(Number.isFinite(el.duration) && el.duration > 0 ? el.duration : null)
    el.onerror = () => finish(null)
    el.src = url
  })
}

/** First format this browser can record: WebM on Chrome and Firefox, MP4 on older Safari. */
export function recordingFormat(): string | null {
  if (typeof MediaRecorder === 'undefined' || !navigator.mediaDevices?.getUserMedia) return null
  return ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus', 'audio/webm'].find((m) => MediaRecorder.isTypeSupported(m)) ?? null
}

export function formatTime(seconds: number): string {
  const s = Math.floor(seconds)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}
