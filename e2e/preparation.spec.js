import { test, expect, catalog, capture, noHorizontalOverflow } from './fixtures.js'

test('players see setup before starting and can inspect a saved practice without starting it', async ({
  page
}, testInfo) => {
  const preparation = page.getByRole('region', { name: 'Before you start', exact: true })
  await expect(preparation).toContainText('Self-paced')
  await expect(preparation).toContainText('Ball')
  await expect(preparation).toContainText('6 × 6 m')
  await expect(preparation).toContainText('Solo')
  await expect(preparation).toContainText('Ball control · Passing')
  const start = page.getByRole('button', { name: 'Start practice', exact: true })
  expect((await preparation.boundingBox()).y).toBeLessThan((await start.boundingBox()).y)
  await noHorizontalOverflow(page)
  await capture(page, testInfo, 'preparation-before-start')
  await page.getByRole('button', { name: 'Save assigned practice', exact: true }).click()
  const saved = page.getByLabel('Saved practices', { exact: true })
  await saved.getByRole('button', { name: new RegExp(catalog.assignments[0].title) }).click()
  await expect(saved.getByRole('region', { name: 'Before you start' })).toContainText('6 × 6 m')
  await expect(page.getByRole('region', { name: 'Practice controls' })).toHaveCount(0)
  await saved.getByRole('button', { name: 'Start this practice', exact: true }).click()
  await expect(page.getByRole('region', { name: 'Practice controls' })).toBeVisible()
})

test('incomplete setup never appears as no equipment or a solo-only practice', async ({ page, context }) => {
  const partial = structuredClone(catalog)
  delete partial.assignments[0].drills[1].metadata.requirements
  await context.route('**/api/catalog', (route) => route.fulfill({ json: partial }))
  await page.reload()
  const preparation = page.getByRole('region', { name: 'Before you start' })
  await expect(preparation).toContainText('Partial list')
  await expect(preparation).toContainText('Some drills unspecified')
  await expect(page.getByRole('button', { name: 'Start practice', exact: true })).toBeEnabled()
})

async function loadWarmup(page, context, seconds) {
  const sample = structuredClone(catalog)
  const practice = sample.assignments[0]
  practice.note = `Warm up for ${seconds} seconds. Allow about 20–25 minutes including rests.`
  practice.drills[0] = {
    ...practice.drills[0], mode: 'reps', reps: 3, restSec: 0,
    instructions: `Setup: Use a mat. Before the session, warm up for ${seconds} seconds with easy marching. Place both feet on the line.\nTap the ball.`
  }
  await context.route('**/api/catalog', (route) => route.fulfill({ json: sample }))
  await page.reload()
  await expect(page.getByRole('region', { name: 'Before you start' })).toContainText('Allow 20–25 min')
  await page.getByRole('button', { name: 'Start practice', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Warm-up', exact: true })).toBeVisible()
}

test('prescribed warm-up can pause, persist and skip straight to the fresh first set', async ({ page, context }) => {
  await loadWarmup(page, context, 240)
  const controls = page.getByRole('region', { name: 'Warm-up controls' })
  await expect(page.getByText(/with easy marching/)).toBeVisible()
  await controls.getByRole('button', { name: 'Pause', exact: true }).click()
  await expect(controls.getByRole('button', { name: 'Resume', exact: true })).toBeVisible()
  const paused = await controls.getByRole('timer').innerText()
  await page.reload()
  await expect(controls.getByRole('timer')).toHaveText(paused)
  await controls.getByRole('button', { name: 'Resume', exact: true }).click()
  await controls.getByRole('button', { name: 'Skip to set 1' }).click()
  await expect(page.getByRole('region', { name: 'Practice controls' })).toBeVisible()
  const guide = page.getByRole('button', { name: 'Drill guide' })
  await guide.click()
  const setup = page.getByRole('dialog').locator('.qt-equipment')
  await expect(setup).toContainText('Place both feet on the line.')
  await expect(setup).not.toContainText('warm up')
  await page.getByRole('button', { name: 'Close dialog' }).click()
  await expect(page.getByRole('button', { name: 'Add one repetition' })).toBeVisible()
  await noHorizontalOverflow(page)
})

test('the warm-up reaching zero offers Start set 1 and waits for the tap', async ({ page, context }) => {
  await loadWarmup(page, context, 2)
  const controls = page.getByRole('region', { name: 'Warm-up controls' })
  await expect(controls.getByRole('timer')).toHaveText('0:00')
  await controls.getByRole('button', { name: 'Start set 1' }).click()
  await expect(page.getByRole('region', { name: 'Practice controls' })).toBeVisible()
})
