import { useState, type ReactNode } from 'react'
import { Button, Field, Input, Notice, TextArea } from '../components/ui'
import { useCatalog, useCatalogState } from '../lib/catalog'
import { supabase } from '../lib/supabase'
import type { Script } from '../lib/types'
import { youtubeId } from '../lib/youtube'
import { PageTitle, message } from './shared'

export function SettingsPage() {
  const { settings } = useCatalog()
  const { reload } = useCatalogState()
  const [s, setS] = useState(settings)
  const [regions, setRegions] = useState(settings.region_suggestions.join('\n'))
  const [video, setVideo] = useState(settings.intro_video_id ? `https://youtu.be/${settings.intro_video_id}` : '')
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null)
  const toggle = (label: string, help: string, value: boolean, onChange: (v: boolean) => void) => (
    <label className="flex items-start gap-3"><input type="checkbox" className="mt-1 size-5 shrink-0" checked={value} onChange={(e) => onChange(e.target.checked)} /><span><span className="font-semibold text-ink">{label}</span><span className="block text-sm text-muted">{help}</span></span></label>
  )
  const script = (code: Script, label: string) => (
    <label key={code} className="flex min-h-9 items-center gap-2"><input type="checkbox" className="size-5" checked={s.enabled_scripts.includes(code)}
      onChange={(e) => setS({ ...s, enabled_scripts: (['arabic', 'tifinagh', 'latin'] as Script[]).filter((x) => (x === code ? e.target.checked : s.enabled_scripts.includes(x))) })} />{label}</label>
  )
  return (
    <>
      <PageTitle>Settings</PageTitle>
      <form className="max-w-4xl" onSubmit={async (e) => {
        e.preventDefault()
        if (!s.enabled_scripts.length) return setResult({ ok: false, text: 'Keep at least one writing system.' })
        const videoId = youtubeId(video)
        if (video.trim() && !videoId) return setResult({ ok: false, text: 'The video link is not a YouTube video. Copy it with the Share button on YouTube.' })
        setBusy(true)
        const { data, error } = await supabase.from('app_settings').update({
          submissions_open: s.submissions_open, enabled_scripts: s.enabled_scripts, allow_own_reading_text: s.allow_own_reading_text,
          contact_info: s.contact_info?.trim() || null, max_recording_seconds: s.max_recording_seconds, daily_upload_limit_mb: s.daily_upload_limit_mb,
          intro_video_id: videoId,
          region_suggestions: regions.split('\n').map((r) => r.trim()).filter(Boolean),
        }).eq('id', true).select()
        setBusy(false)
        const ok = !error && data.length === 1
        setResult({ ok, text: ok ? 'Settings saved.' : message(error) })
        if (ok) reload()
      }}>
        <Section title="Collection">
          {toggle('Accept contributions', 'Turn off to pause collection. The website stays readable.', s.submissions_open, (v) => setS({ ...s, submissions_open: v }))}
          <Field label="Longest recording, in seconds"><Input type="number" required min={10} max={1800} value={s.max_recording_seconds} onChange={(e) => setS({ ...s, max_recording_seconds: e.target.valueAsNumber })} /></Field>
          <Field label="Audio accepted per day, in MB" help="Protects your storage. The free Supabase plan holds 1 GB in total."><Input type="number" required min={1} max={100000} value={s.daily_upload_limit_mb} onChange={(e) => setS({ ...s, daily_upload_limit_mb: e.target.valueAsNumber })} /></Field>
        </Section>
        <Section title="Contribution form">
          {toggle('Contributors may write their own reading text', 'For type C. When off, only your reading texts are offered.', s.allow_own_reading_text, (v) => setS({ ...s, allow_own_reading_text: v }))}
          <fieldset><legend className="font-semibold text-ink">Writing systems for Tachelhit</legend><p className="mb-1 text-sm text-muted">With more than one, contributors choose.</p>{script('arabic', 'Arabic script')}{script('tifinagh', 'Tifinagh')}{script('latin', 'Latin script')}</fieldset>
          <Field label="Suggested regions" help="One per line. Contributors can also type another."><TextArea dir="auto" rows={8} value={regions} onChange={(e) => setRegions(e.target.value)} /></Field>
        </Section>
        <Section title="Public pages">
          <Field label="Explainer video on the home page" help="Paste the link of a public or unlisted YouTube video. Leave empty to hide the section."><Input dir="ltr" inputMode="url" placeholder="https://youtu.be/…" value={video} onChange={(e) => setVideo(e.target.value)} /></Field>
          <Field label="Public contact" help="Shown on the data-use and withdrawal pages, for people who lost their code. Use an address you are happy to publish."><Input dir="auto" maxLength={300} value={s.contact_info ?? ''} onChange={(e) => setS({ ...s, contact_info: e.target.value })} /></Field>
        </Section>
        <div className="grid gap-4 border-t-2 border-ink pt-5 lg:ps-[17rem]">
        {result && <Notice tone={result.ok ? 'success' : 'error'}>{result.text}</Notice>}
        <Button type="submit" busy={busy} className="min-h-12 justify-self-start px-6">Save settings</Button>
        </div>
      </form>
    </>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="grid gap-x-8 gap-y-4 border-t-2 border-ink pt-5 pb-9 lg:grid-cols-[15rem_minmax(0,1fr)]">
      <h2 className="text-xl">{title}</h2>
      <div className="grid gap-6">{children}</div>
    </section>
  )
}
