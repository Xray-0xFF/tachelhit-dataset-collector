import { readFileSync } from 'node:fs'
import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Download, type Page } from '@playwright/test'
import { unzipSync, strFromU8 } from 'fflate'
import { CONSENT_VERSION } from '../../src/lib/consent'
import { anon, sql, user } from '../local-stack'
import { unique, wav } from './helpers'

const consent = { research: true, adult_or_guardian: true, public_release: false, voice_synthesis: false, version: CONSENT_VERSION }
async function send(fields: object, audio?: Buffer) {
  const key = crypto.randomUUID() + crypto.randomUUID()
  const c = anon()
  const { data, error } = await c.rpc('begin_submission', { p: { client_request_id: crypto.randomUUID(), contributor_key: key, consent,
    audio: audio ? [{ mime_type: 'audio/wav', size_bytes: audio.length, duration_seconds: 1 }] : [], ...fields } })
  if (error) throw error
  if (!audio) return data
  const up = await c.storage.from('recordings').upload(data.uploads[0].path, audio, { contentType: 'audio/wav' })
  if (up.error) throw up.error
  return (await c.rpc('finalize_submission', { p_submission_id: data.submission_id, p_contributor_key: key })).data
}
async function signIn(page: Page, u: { email: string; password: string }) {
  await page.goto('/admin')
  await page.getByLabel('Email').fill(u.email)
  await page.getByLabel('Password').fill(u.password)
  await page.getByRole('button', { name: 'Sign in' }).click()
}
const read = async (d: Download) => readFileSync(await d.path())

test('sign-in: wrong password, non-administrator, sign out', async ({ page }) => {
  const outsider = await user('outsider', false)
  await signIn(page, { ...outsider, email: outsider.email, password: 'wrong' })
  await expect(page.getByText('The email or password is not correct.')).toBeVisible()
  await signIn(page, outsider)
  await expect(page.getByText('This account is not an administrator.')).toBeVisible()
  await page.getByRole('button', { name: 'Sign out' }).click()
  await expect(page.getByRole('heading', { name: 'Administrator sign-in' })).toBeVisible()
  const admin = await user('admin', true)
  await signIn(page, admin)
  await expect(page.getByRole('heading', { name: 'Overview' })).toBeVisible()
  await page.getByRole('button', { name: 'Sign out' }).click()
  await page.goto('/admin/submissions')
  await expect(page.getByRole('heading', { name: 'Administrator sign-in' })).toBeVisible()
})

test('review speech, correct it, approve it, export it, delete it', async ({ page }) => {
  const [admin, original, tone] = [await user('admin', true), unique('نص أصلي'), wav()]
  const s = await send({ topic_id: '16.10', task_type: 'A', transcription: { text: original }, dialect: 'Tata - طاطا' }, tone)
  await signIn(page, admin)
  await page.getByRole('link', { name: 'Submissions', exact: true }).click()
  await page.getByLabel('Search').fill(s.record_code)
  await page.getByLabel('Search').press('Enter')
  await page.getByRole('link', { name: s.record_code }).click()
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeEnabled()
  expect(await page.locator('audio').evaluate(async (a: HTMLAudioElement) => { a.muted = true; await a.play(); return a.duration })).toBeCloseTo(1, 1)
  await page.getByRole('button', { name: 'Reject', exact: true }).click()
  await expect(page.getByText(/Write a reason first/)).toBeVisible()
  await page.getByLabel('Transcription', { exact: true }).fill('نص مصحح، "مراجع"')
  await expect(page.getByText('Original, kept unchanged:')).toBeVisible()
  await page.getByRole('group', { name: /Transcription matches/ }).getByLabel('Verified').check()
  await page.getByLabel('Internal note').fill('أصلحت كلمة')
  await page.getByRole('button', { name: 'Approve' }).click()
  await expect(page.getByRole('button', { name: 'Save and keep approved' })).toBeVisible()
  await expect(page.getByText('أصلحت كلمة')).toBeVisible()
  expect(sql(`select concat_ws('|', status, original_text, reviewed_text, t.is_verified, a.is_verified) from submissions s join transcriptions t on t.submission_id = s.id join audio_files a on a.submission_id = s.id where s.id = '${s.submission_id}'`))
    .toBe(`approved|${original}|نص مصحح، "مراجع"|t|f`)

  await page.getByRole('link', { name: 'Export' }).click()
  await page.getByLabel('Topic').selectOption('16.10')
  await page.getByRole('button', { name: 'Prepare export' }).click()
  await expect(page.getByRole('heading', { name: /submission\(s\) ready/ })).toBeVisible()
  const download = async (name: string) => (await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name, exact: true }).click()]))[0]
  const manifest = JSON.parse((await read(await download('Audio manifest, JSON'))).toString())
  const row = manifest.find((r: any) => r.sample_id === s.record_code)
  expect(row).toMatchObject({ topic_id: '16.10', task_type: 'A', text: 'نص مصحح، "مراجع"', language: 'shi', dialect: 'Tata - طاطا', verified: true, audio_verified: false })
  expect(row.audio_path).toMatch(new RegExp(`^audio/${s.record_code}_1610_NS_P\\d{4,}\\.wav$`))
  const csv = (await read(await download('All text records, CSV'))).toString()
  expect(csv.startsWith('\uFEFFsample_id,')).toBe(true)
  expect(csv).toContain('"نص مصحح، ""مراجع"""')
  const zip = unzipSync(await read(await download('ZIP')))
  expect(Buffer.from(zip[row.audio_path]!)).toEqual(tone)
  expect(JSON.parse(strFromU8(zip['manifest.json']!)).map((r: any) => r.audio_path).sort()).toEqual(Object.keys(zip).filter((k) => k.startsWith('audio/')).sort())

  await page.goto(`/admin/submissions/${s.submission_id}`)
  await page.getByRole('button', { name: 'Delete this submission' }).click()
  await page.getByRole('button', { name: 'Delete permanently' }).click()
  await expect(page).toHaveURL(/\/admin\/submissions$/)
  expect(sql(`select count(*) from submissions where id = '${s.submission_id}'`)).toBe('0')
  expect(sql(`select count(*) from storage.objects where name like '${s.submission_id}/%'`)).toBe('0')
})

test('several recordings in one contribution: review each, export each with its text', async ({ page }) => {
  const key = crypto.randomUUID() + crypto.randomUUID()
  const [first, second] = [unique('الأول'), unique('الثاني')]
  const files = [wav(1), wav(2)]
  const c = anon()
  const { data } = await c.rpc('begin_submission', { p: { client_request_id: crypto.randomUUID(), contributor_key: key, consent, topic_id: '16.09', task_type: 'A', transcriptions: [{ text: first }, { text: second }],
    audio: files.map((f, i) => ({ mime_type: 'audio/wav', size_bytes: f.length, duration_seconds: i + 1, item_position: i + 1 })) } })
  for (const [i, f] of files.entries()) await c.storage.from('recordings').upload(data.uploads[i].path, f, { contentType: 'audio/wav' })
  const s = (await c.rpc('finalize_submission', { p_submission_id: data.submission_id, p_contributor_key: key })).data
  await signIn(page, await user('admin', true))
  await page.getByRole('heading', { name: 'Overview' }).waitFor()
  await page.goto(`/admin/submissions/${s.submission_id}`)
  const two = page.locator('section', { has: page.getByRole('heading', { name: 'Recording 2' }) })
  await expect(two.getByLabel('Transcription', { exact: true })).toHaveValue(second)
  await expect(two.getByText('0:02', { exact: true })).toBeVisible()
  await two.getByRole('group', { name: /Transcription matches/ }).getByLabel('Verified').check()
  await page.getByRole('button', { name: 'Approve' }).click()
  await expect(page.getByRole('button', { name: 'Save and keep approved' })).toBeVisible()

  await page.getByRole('link', { name: 'Export' }).click()
  await page.getByLabel('Topic').selectOption('16.09')
  await page.getByRole('button', { name: 'Prepare export' }).click()
  const [d] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'ZIP', exact: true }).click()])
  const zip = unzipSync(await read(d))
  const rows = JSON.parse(strFromU8(zip['manifest.json']!)).filter((r: any) => r.sample_id.startsWith(s.record_code)).sort((a: any, b: any) => a.sample_id.localeCompare(b.sample_id))
  expect(rows.map((r: any) => [r.sample_id, r.text, r.verified])).toEqual([[`${s.record_code}-1`, first, false], [`${s.record_code}-2`, second, true]])
  rows.forEach((r: any, i: number) => expect(Buffer.from(zip[r.audio_path]!)).toEqual(files[i]))
})

test('question-answer export, targets and progress', async ({ page }) => {
  const admin = await user('admin', true)
  const question = unique('How do you say "thank you"?')
  const s = await send({ topic_id: '27.04', task_type: 'B', question_answers: [{ question_text: question, question_language: 'en', answer_text: 'تانميرت' }] })
  await signIn(page, admin)
  await expect(page.getByRole('heading', { name: 'Overview' })).toBeVisible()
  await page.goto(`/admin/submissions/${s.submission_id}`)
  await page.getByRole('button', { name: 'Approve' }).click()
  await expect(page.getByRole('button', { name: 'Save and keep approved' })).toBeVisible()

  await page.getByRole('link', { name: 'Progress and targets' }).click()
  await page.getByLabel('Search').fill('27.04')
  await page.getByLabel('Type').selectOption('B')
  await page.getByLabel('Target').fill('5000')
  await page.getByRole('button', { name: 'Set for 1 topic(s), type B' }).click()
  await expect(page.getByText('Set 1 target(s) to 5000.')).toBeVisible()
  const approved = sql(`select count(*) from question_answers q join submissions s on s.id = q.submission_id where topic_id = '27.04' and status = 'approved'`)
  await expect(page.getByRole('table').getByText(`${approved} of 5000 approved`)).toBeVisible()

  await page.getByRole('link', { name: 'Export' }).click()
  await page.getByLabel('Topic').selectOption('27.04')
  await page.getByRole('button', { name: 'Prepare export' }).click()
  const [d] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Question-answer pairs, JSONL' }).click()])
  const lines = (await read(d)).toString().trim().split('\n').map((l) => JSON.parse(l))
  expect(lines.find((l) => l.question === question)).toMatchObject({ sample_id: s.record_code, topic_id: '27.04', question_language: 'en', answer_tachelhit: 'تانميرت', verified: false })
})

test('reading texts and settings', async ({ page }) => {
  await signIn(page, await user('admin', true))
  const text = unique('جملة للقراءة')
  await page.getByRole('link', { name: 'Reading texts' }).click()
  await page.getByLabel('Topic').selectOption('05.05')
  await page.getByLabel('Texts').fill(`${text}\n\n${text} ب`)
  await page.getByRole('button', { name: 'Add' }).click()
  await expect(page.getByText(text)).toHaveCount(2)
  await page.getByRole('link', { name: 'Settings' }).click()
  await page.getByLabel('Longest recording, in seconds').fill('240')
  await page.getByRole('button', { name: 'Save settings' }).click()
  await expect(page.getByText('Settings saved.')).toBeVisible()
  expect(sql('select max_recording_seconds from app_settings')).toBe('240')
})

test('layout and accessibility', async ({ page }) => {
  const s = await send({ topic_id: '01.02', task_type: 'A', transcription: { text: unique('أكادير') } }, wav())
  await signIn(page, await user('admin', true))
  await page.getByRole('heading', { name: 'Overview' }).waitFor()
  for (const path of ['', '/submissions', `/submissions/${s.submission_id}`, '/progress', '/passages', '/export', '/settings']) {
    await page.goto(`/admin${path}`)
    await page.locator('h1').waitFor()
    for (const width of [390, 1280]) {
      await page.setViewportSize({ width, height: 900 })
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${path} at ${width}px`).toBeLessThanOrEqual(0)
    }
    const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()
    expect(violations.map((v) => `${path} ${v.id}: ${v.nodes.map((n) => n.target).join(' ; ')}`)).toEqual([])
  }
})

test('explainer video: set in the dashboard, loads from YouTube only when played', async ({ page }) => {
  sql('update app_settings set intro_video_id = null')
  const requests: string[] = []
  await page.route(/youtube|ytimg|google/, (r) => { requests.push(r.request().url()); return r.fulfill({ contentType: 'text/html', body: 'video' }) })
  await signIn(page, await user('admin', true))
  await page.getByRole('heading', { name: 'Overview' }).waitFor()
  await page.goto('/')
  await page.getByRole('heading', { level: 1 }).waitFor()
  await expect(page.getByRole('button', { name: 'Play the video' })).toHaveCount(0)
  await page.goto('/admin/settings')
  const link = page.getByLabel('Explainer video on the home page')
  await link.fill('https://example.com/video')
  await page.getByRole('button', { name: 'Save settings' }).click()
  await expect(page.getByText(/not a YouTube video/)).toBeVisible()
  await link.fill('https://youtu.be/abcDEF_12-3?si=share')
  await page.getByRole('button', { name: 'Save settings' }).click()
  await expect(page.getByText('Settings saved.')).toBeVisible()
  await page.goto('/')
  await page.setViewportSize({ width: 320, height: 700 })
  await page.getByRole('button', { name: 'Play the video' }).waitFor()
  expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()).violations).toEqual([])
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
  expect(requests).toEqual([])
  await page.getByRole('button', { name: 'Play the video' }).click()
  await expect(page.frameLocator('iframe').getByText('video')).toBeVisible()
  expect(requests[0]).toContain('https://www.youtube-nocookie.com/embed/abcDEF_12-3')
})
