import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { setLang } from './helpers'

test('catalog: search by ID, title and category, and filter', async ({ page }) => {
  await setLang(page, 'en')
  await page.goto('/')
  await expect(page.getByText('30 categories, 334 topics')).toBeVisible()
  await page.getByLabel('Find a topic').fill('املو')
  await page.getByRole('button', { name: 'Search' }).click()
  await expect(page.getByRole('status')).toHaveText('1 topics')
  await expect(page.getByText('تحضير أملو')).toBeVisible()
  await page.getByLabel('Find a topic').fill('')
  await expect(page.getByRole('status')).toHaveText('334 topics')
  await page.getByLabel('Find a topic').fill('27.04')
  await expect(page.getByRole('status')).toHaveText('1 topics')
  await page.getByLabel('Find a topic').fill('cooking')
  await expect(page.getByRole('status')).toHaveText('14 topics')
  await page.getByLabel('Find a topic').fill('')
  // Categories are a list on wide screens and part of the filter panel on phones.
  const filters = page.getByRole('button', { name: 'Filters' })
  if (await filters.isVisible()) {
    await filters.click()
    await page.getByRole('combobox', { name: 'Category' }).selectOption('13')
  } else await page.getByRole('button', { name: 'Communication and everyday dialogues' }).click()
  await expect(page.getByRole('status')).toHaveText('15 topics')
  await page.getByText('Reading aloud', { exact: true }).click()
  await expect(page).toHaveURL(/type=C/)
  await page.getByRole('link', { name: /13\.14/ }).click()
  await expect(page.getByText('كيف تسلّم على جارك، وبماذا يجيبك؟')).toBeVisible()
})

test('unknown addresses are handled', async ({ page }) => {
  await setLang(page, 'en')
  for (const path of ['/nope', '/catalog/99.99', '/catalog/04.02/z']) {
    await page.goto(path)
    await expect(page.getByText('This page does not exist.')).toBeVisible()
  }
})

for (const lang of ['ar', 'fr', 'en'] as const) {
  test(`layout and accessibility: ${lang}`, async ({ page }) => {
    await setLang(page, lang)
    for (const path of ['/', '/catalog', '/catalog/04.02', '/catalog/04.02/a', '/catalog/27.01/b', '/catalog/04.02/c', '/translate', '/data-use', '/withdraw']) {
      await page.goto(path)
      await page.locator('h1').waitFor()
      await expect(page.locator('html')).toHaveAttribute('dir', lang === 'ar' ? 'rtl' : 'ltr')
      for (const width of [320, 390, 768, 1280]) {
        await page.setViewportSize({ width, height: 800 })
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${path} at ${width}px`).toBeLessThanOrEqual(0)
      }
      const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()
      expect(violations.map((v) => `${path} ${v.id}: ${v.nodes.map((n) => n.target).join(' ; ')}`)).toEqual([])
    }
  })
}
