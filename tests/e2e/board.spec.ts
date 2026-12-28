import { expect, test } from '@playwright/test'

const looks = ['lanes', 'calendar'] as const

for (const look of looks) {
  for (const width of [320, 390, 768, 1200, 1440]) {
    for (const colorScheme of ['light', 'dark'] as const) {
      test(`${look} at ${width} px, ${colorScheme}`, async ({ browser }) => {
        const context = await browser.newContext({
          viewport: { width, height: width < 768 ? 844 : 900 },
          colorScheme,
        })
        await context.addCookies([{ name: 'look', value: look, url: 'http://localhost:3100' }])
        const page = await context.newPage()
        await page.goto('http://localhost:3100/board')
        await expect(page.locator('html')).toHaveAttribute('data-look', look)

        const nadia = page.getByRole('button', { name: /^Nadia/ })
        await nadia.click()
        await expect(page.getByText('One long run left').filter({ visible: true })).toHaveCount(1)
        await page.evaluate(() => document.fonts.ready)
        await page.screenshot({ path: `test-results/shots/${look}-${width}-${colorScheme}.png`, fullPage: true })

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
}

test('the switch changes the design and keeps it on other screens', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await expect(page).toHaveURL(/\/board$/)
  await page.getByRole('button', { name: '2. Calendar' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-look', 'calendar')
  for (const name of ['Today', 'Log', 'Plan', 'Me']) {
    await page.getByRole('navigation').getByRole('link', { name }).click()
    await expect(page.getByRole('heading', { level: 1, name })).toBeVisible()
    await expect(page.locator('html')).toHaveAttribute('data-look', 'calendar')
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
  for (const name of ['1. Lanes', '2. Calendar']) {
    expect((await page.getByRole('button', { name }).boundingBox())!.height).toBeGreaterThanOrEqual(48)
  }
})
