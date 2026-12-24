import { expect, type Page } from '@playwright/test'

/** A real, playable WAV file: a 440 Hz tone. */
export function wav(seconds = 1): Buffer {
  const rate = 16000
  const n = rate * seconds
  const b = Buffer.alloc(44 + n * 2)
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22)
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40)
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin((i / rate) * 2 * Math.PI * 440) * 8000), 44 + i * 2)
  return b
}
export const unique = (text: string) => `${text} ${Math.random().toString(36).slice(2, 10)}`

export async function setLang(page: Page, lang: 'ar' | 'fr' | 'en') {
  await page.addInitScript((l) => localStorage.setItem('lang', l), lang)
}
export async function record(page: Page, ms = 1500) {
  await page.getByRole('button', { name: 'Start recording' }).first().click()
  await page.waitForTimeout(ms)
  await page.getByRole('button', { name: 'Stop recording' }).click()
}
export async function consentAndSend(page: Page) {
  await page.getByLabel(/I agree that my contribution is collected/).check()
  await page.getByLabel(/I am 18 or older/).check()
  await page.getByRole('button', { name: 'Send contribution' }).click()
}
export async function receipt(page: Page) {
  await expect(page.getByRole('heading', { name: 'Contribution received, thank you!' })).toBeVisible()
  return { record: (await page.getByTestId('record-code').textContent())!, code: (await page.getByTestId('withdrawal-code').textContent())! }
}
