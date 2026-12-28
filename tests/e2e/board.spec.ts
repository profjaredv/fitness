import { expect, test } from '@playwright/test'

for (const width of [320, 390, 768, 1200, 1440]) {
  for (const colorScheme of ['light', 'dark'] as const) {
    test(`board at ${width} px, ${colorScheme}`, async ({ browser }) => {
      const context = await browser.newContext({
        viewport: { width, height: width < 768 ? 844 : 900 },
        colorScheme,
      })
      const page = await context.newPage()
      await page.goto('http://localhost:3100/board')
      const nadia = page.getByRole('button', { name: /^Nadia/ })
      await nadia.click()
      await expect(page.getByText('One long run left').filter({ visible: true })).toHaveCount(1)
      await page.evaluate(() => document.fonts.ready)
      await page.screenshot({ path: `test-results/shots/board-${width}-${colorScheme}.png`, fullPage: true })

      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      )
      expect(overflow).toBe(0)

      // The widest layout shows cards, details, and activity side by side.
      if (width === 1440) {
        const details = (await page.getByRole('complementary', { name: 'Selected person' }).boundingBox())!
        const activity = (await page.getByRole('complementary', { name: 'Family activity' }).boundingBox())!
        expect(activity.x).toBeGreaterThan(details.x + details.width)
        expect(activity.y).toBe(details.y)
      }
      await context.close()
    })
  }
}

test('the navigation reaches every screen', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await expect(page).toHaveURL(/\/board$/)
  for (const name of ['Today', 'Log', 'Plan', 'Me']) {
    await page.getByRole('navigation').getByRole('link', { name }).click()
    await expect(page.getByRole('heading', { level: 1, name })).toBeVisible()
  }
})

test('every tap target is at least 48 px tall at 320 px wide', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 })
  await page.goto('/board')
  for (const link of await page.getByRole('navigation').getByRole('link').all()) {
    const box = (await link.boundingBox())!
    expect(box.height).toBeGreaterThanOrEqual(48)
    expect(box.width).toBeGreaterThanOrEqual(48)
  }
})
