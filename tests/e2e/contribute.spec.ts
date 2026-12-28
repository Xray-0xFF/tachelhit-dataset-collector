import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { sql } from '../local-stack'
import { consentAndSend, receipt, record, setLang, unique, wav } from './helpers'

test.beforeEach(async ({ page }) => setLang(page, 'en'))
const accessible = async (page: Page, step: string) => {
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()
  expect(violations.map((v) => `${step} ${v.id}: ${v.nodes.map((n) => n.target).join(' ; ')}`)).toEqual([])
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), step).toBeLessThanOrEqual(0)
}
const status = (code: string) => sql(`select status from submissions where record_code = '${code}'`)

test('type A: record, replace, transcribe, consent and send', async ({ page }) => {
  const text = unique('أزول فلاون')
  await page.goto('/catalog/04.02')
  await page.getByRole('link', { name: /Natural speech/ }).click()
  await expect(page).toHaveURL(/\/catalog\/04\.02\/a$/)
  await page.getByRole('button', { name: 'Continue to review' }).click()
  await expect(page.getByText('Add a recording.')).toBeVisible()
  await expect(page.getByText('This field is required.')).toBeVisible()

  await record(page)
  await expect(page.getByText(/The sound is very low/)).toHaveCount(0)
  const first = await page.locator('audio').getAttribute('src')
  // The recording really plays.
  expect(await page.locator('audio').evaluate(async (a: HTMLAudioElement) => { a.muted = true; await a.play(); await new Promise((r) => setTimeout(r, 400)); return a.currentTime })).toBeGreaterThan(0)
  await page.getByRole('button', { name: 'Record again' }).click()
  await page.waitForTimeout(1500)
  await accessible(page, 'recording')
  await page.getByRole('button', { name: 'Stop recording' }).click()
  await expect(page.locator('audio')).not.toHaveAttribute('src', first!)
  // The player's own controls: move to a position, play, pause.
  const position = page.getByRole('slider', { name: 'Playback position' })
  await position.fill('1')
  expect(await page.locator('audio').evaluate((a: HTMLAudioElement) => a.currentTime)).toBeCloseTo(1, 0)
  await page.getByRole('button', { name: 'Play', exact: true }).click()
  await page.getByRole('button', { name: 'Pause' }).click()
  expect(await page.locator('audio').evaluate((a: HTMLAudioElement) => a.paused)).toBe(true)
  await page.getByLabel('Write exactly what you said').fill(`  ${text}\n`)
  await page.locator('summary', { hasText: 'Translation or summary' }).click()
  await page.getByLabel('Translation or summary').fill('Hello everyone')
  await page.getByText('Optional details').click()
  await page.getByLabel('Dialect or region').fill('Tiznit - تيزنيت')
  await page.getByRole('button', { name: 'Continue to review' }).click()

  await page.getByRole('button', { name: 'Send contribution' }).click()
  await expect(page.getByText(/Both required consents are needed/)).toBeVisible()
  await accessible(page, 'review')
  expect(sql(`select count(*) from transcriptions where original_text = '${text}'`)).toBe('0')
  await consentAndSend(page)
  const { record: code, code: secret } = await receipt(page)
  await accessible(page, 'receipt')
  expect(secret).toMatch(/^[0-9A-F-]{14}$/)
  expect(sql(`select concat_ws('|', s.status, s.topic_id, s.dialect, s.consent_public_release, t.original_text, t.translation_language, a.is_stored, a.mime_type, a.duration_seconds > 1, t.is_verified)
    from submissions s join transcriptions t on t.submission_id = s.id join audio_files a on a.submission_id = s.id where record_code = '${code}'`))
    .toBe(`pending|04.02|Tiznit - تيزنيت|f|${text}|en|t|audio/webm|t|f`)
})

test('type A: several recordings, each with its own text', async ({ page }) => {
  const texts = [unique('أزول'), unique('تانميرت'), unique('أركان')]
  await page.goto('/catalog/04.03/a')
  const files = page.locator('input[type=file]')
  const boxes = page.getByLabel('Write exactly what you said')
  const add = page.getByRole('button', { name: 'Add another recording' })
  // Adding a recording does not interrupt the one in progress.
  await page.getByRole('button', { name: 'Start recording' }).click()
  await page.waitForTimeout(700)
  await add.click()
  await expect(page.getByRole('group', { name: 'Recording 2' }).getByText('Recording 2').last()).toBeInViewport()
  await expect(page.getByRole('button', { name: 'Start recording' })).toBeFocused()
  await page.waitForTimeout(700)
  await page.getByRole('button', { name: 'Stop recording' }).click()
  await boxes.nth(0).fill(texts[0]!)
  await add.click()
  await add.click()
  await expect(boxes).toHaveCount(4)
  // The third is removed; the fourth takes its place.
  await boxes.nth(2).fill('to be removed')
  await boxes.nth(3).fill(texts[2]!)
  await page.getByRole('button', { name: 'Remove: Recording 3' }).click()
  await files.nth(1).setInputFiles({ name: 'third.wav', mimeType: 'audio/wav', buffer: wav(3) })
  await page.getByRole('button', { name: 'Continue to review' }).click()
  await expect(page.getByText('Add a recording.')).toHaveCount(1)
  await expect(page.getByText('This field is required.')).toHaveCount(1)
  await files.nth(0).setInputFiles({ name: 'second.wav', mimeType: 'audio/wav', buffer: wav(2) })
  await boxes.nth(1).fill(texts[1]!)
  await accessible(page, 'several recordings')
  await page.getByRole('button', { name: 'Continue to review' }).click()
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toHaveCount(3)
  await accessible(page, 'review of several recordings')
  // Going back keeps everything.
  await page.getByRole('button', { name: 'Go back and edit' }).click()
  await expect(boxes.nth(2)).toHaveValue(texts[2]!)
  await page.getByRole('button', { name: 'Continue to review' }).click()

  // The connection drops at the second file; trying again completes the same record.
  let sent = 0
  await page.route('**/storage/v1/object/**', (r) => (++sent === 2 ? r.abort() : r.continue()))
  await consentAndSend(page)
  await expect(page.getByText('Your contribution has not been saved yet.')).toBeVisible()
  await page.getByRole('button', { name: 'Try again' }).click()
  const { record: code } = await receipt(page)
  expect(sql(`select string_agg(concat_ws(':', t.position, t.original_text, coalesce(a.original_filename, 'recorded'), a.is_stored), ',' order by t.position) from transcriptions t join audio_files a on a.id = t.audio_file_id join submissions s on s.id = t.submission_id where record_code = '${code}'`))
    .toBe(`1:${texts[0]}:recorded:t,2:${texts[1]}:second.wav:t,3:${texts[2]}:third.wav:t`)
})

test('uploads: wrong and oversized files are refused, WAV is accepted', async ({ page }) => {
  await page.goto('/catalog/01.01/a')
  const input = page.locator('input[type=file]')
  await input.setInputFiles({ name: 'fake.mp3', mimeType: 'audio/mpeg', buffer: Buffer.from('<html>not audio</html>'.repeat(100)) })
  await expect(page.getByText('This file is not a supported audio file.')).toBeVisible()
  await input.setInputFiles({ name: 'big.wav', mimeType: 'audio/wav', buffer: Buffer.concat([wav(), Buffer.alloc(26 * 1024 * 1024)]) })
  await expect(page.getByText('The file is larger than 25 MB.')).toBeVisible()
  await input.setInputFiles({ name: 'صوت.wav', mimeType: 'audio/wav', buffer: wav(2) })
  await expect(page.getByText('0:02', { exact: true })).toBeVisible()
  await page.getByLabel('Write exactly what you said').fill(unique('سمينو'))
  await page.getByRole('button', { name: 'Continue to review' }).click()
  await consentAndSend(page)
  const { record: code } = await receipt(page)
  expect(sql(`select original_filename || '|' || mime_type || '|' || duration_seconds from audio_files a join submissions s on s.id = a.submission_id where record_code = '${code}'`)).toBe('صوت.wav|audio/wav|2.00')
})

test('a dropped upload is not reported as saved, and retrying completes the same record', async ({ page }) => {
  const text = unique('تاكات')
  await page.route('**/storage/v1/object/**', (r) => r.abort())
  await page.goto('/catalog/02.01/a')
  await page.locator('input[type=file]').setInputFiles({ name: 'a.wav', mimeType: 'audio/wav', buffer: wav() })
  await page.getByLabel('Write exactly what you said').fill(text)
  await page.getByRole('button', { name: 'Continue to review' }).click()
  await consentAndSend(page)
  await expect(page.getByText('Your contribution has not been saved yet.')).toBeVisible()
  const find = `select string_agg(status::text, ',') from submissions s join transcriptions t on t.submission_id = s.id where original_text = '${text}'`
  expect(sql(find)).toBe('uploading')
  await page.unroute('**/storage/v1/object/**')
  await page.getByRole('button', { name: 'Try again' }).click()
  await receipt(page)
  expect(sql(find)).toBe('pending')
})

test('type B: two pairs, one with recorded audio', async ({ page }) => {
  await page.goto('/catalog/27.03/b')
  await expect(page.getByLabel('Language of the question')).toHaveValue('fr')
  await page.getByLabel('Question', { exact: true }).fill(unique('Comment dit-on bonjour ?'))
  await page.getByLabel('Answer in Tachelhit').fill('أزول')
  await page.getByLabel(/Another possible answer/).fill('صباح لخير')
  await record(page)
  await page.getByRole('button', { name: 'Add another question' }).click()
  await page.getByLabel('Language of the question').nth(1).selectOption('ary')
  await page.getByLabel('Question', { exact: true }).nth(1).fill('كيفاش نقولو شكرا؟')
  await page.getByLabel('Answer in Tachelhit').nth(1).fill('تانميرت')
  await page.getByRole('button', { name: 'Continue to review' }).click()
  await consentAndSend(page)
  const { record: code } = await receipt(page)
  expect(sql(`select string_agg(concat_ws(':', position, question_language, answer_text, (select count(*) from audio_files a where a.question_answer_id = q.id and is_stored)), ',' order by position) from question_answers q join submissions s on s.id = q.submission_id where record_code = '${code}'`))
    .toBe('1:fr:أزول:1,2:ary:تانميرت:0')
})

test('type C: reads a text added by the administrator', async ({ page }) => {
  sql(`insert into reading_passages (topic_id, text) select '20.08', 'نص للقراءة' where not exists (select 1 from reading_passages where topic_id = '20.08')`)
  await page.goto('/catalog/20.08/c')
  await expect(page.locator('p', { hasText: /^نص للقراءة$/ })).toBeVisible()
  await expect(page.getByText(/not part of the original catalog/)).toBeVisible()
  await record(page)
  await page.getByRole('button', { name: 'Continue to review' }).click()
  await page.getByLabel(/voice synthesis research/).check()
  await consentAndSend(page)
  const { record: code } = await receipt(page)
  expect(sql(`select concat_ws('|', kind, original_text, reading_passage_id is not null, consent_voice_synthesis, consent_public_release) from transcriptions t join submissions s on s.id = t.submission_id where record_code = '${code}'`))
    .toBe('reading_text|نص للقراءة|t|t|f')
})

test('translation without a topic, then withdrawal', async ({ page }) => {
  await page.goto('/translate')
  await page.getByLabel('Other language').selectOption('fr')
  await page.getByLabel('Sentence: Tachelhit').fill('مانيك أد تگيت؟')
  await page.getByLabel('Sentence: French').fill(unique('Comment vas-tu ?'))
  await page.getByRole('button', { name: 'Continue to review' }).click()
  await expect(page.getByLabel(/voice synthesis research/)).toHaveCount(0)
  await consentAndSend(page)
  const { record: code } = await receipt(page)
  expect(status(code)).toBe('pending')

  await page.goto('/withdraw')
  await page.getByRole('button', { name: `Withdraw ${code}` }).click()
  await page.getByRole('button', { name: 'Withdraw permanently' }).click()
  await expect(page.getByText(`Contribution ${code} has been withdrawn.`)).toBeVisible()
  expect(status(code)).toBe('withdrawn')
  expect(sql(`select count(*) from translation_pairs t join submissions s on s.id = t.submission_id where record_code = '${code}'`)).toBe('0')
})

test('a blocked microphone is explained and upload still works', async ({ page }) => {
  await page.addInitScript(() => { navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('no', 'NotAllowedError')) })
  await page.goto('/catalog/01.01/a')
  await page.getByRole('button', { name: 'Start recording' }).click()
  await expect(page.getByText(/Microphone access is blocked/)).toBeVisible()
  await expect(page.getByRole('button', { name: 'or choose an audio file' })).toBeVisible()
})

test('a silent microphone is pointed out before sending', async ({ page }) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => new AudioContext().createMediaStreamDestination().stream
  })
  await page.goto('/catalog/01.01/a')
  await record(page)
  // Pure silence can compress to almost nothing, which is reported as empty.
  await expect(page.getByText(/The sound is very low|The recording is empty/)).toBeVisible()
})
