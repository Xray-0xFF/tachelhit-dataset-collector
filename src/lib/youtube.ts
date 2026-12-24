/** Reads the video ID from any usual YouTube link. Returns null if there is none. */
export function youtubeId(link: string): string | null {
  let url: URL
  try {
    url = new URL(/^https?:\/\//i.test(link.trim()) ? link.trim() : `https://${link.trim()}`)
  } catch {
    return null
  }
  const host = url.hostname.replace(/^(www|m|music)\./, '')
  const path = url.pathname.split('/').filter(Boolean)
  const id =
    host === 'youtu.be' ? path[0]
    : host === 'youtube.com' || host === 'youtube-nocookie.com'
      ? url.searchParams.get('v') ?? (['shorts', 'embed', 'live'].includes(path[0] ?? '') ? path[1] : undefined)
      : undefined
  return id && /^[\w-]{11}$/.test(id) ? id : null
}
