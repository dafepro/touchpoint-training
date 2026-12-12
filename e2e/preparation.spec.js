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

async function recordLastSet(page, context, cue, next, reps = 3) {
  const sample = structuredClone(catalog)
  const drill = sample.assignments[0].drills[1]
  sample.assignments[0].drills = [{ ...drill, instructions: cue }]
  await context.route('**/api/catalog', route => route.fulfill({ json: sample }))
  await page.reload()
  await page.getByRole('button', { name: 'Start practice', exact: true }).click()
  if (reps !== drill.reps) await page.getByRole('spinbutton', { name: 'Reps to record' }).fill(String(reps))
  await page.getByRole('button', { name: `Log ${reps} reps & ${next}`, exact: true }).click()
}

test('cooldown can be skipped and saved without changing the rep count', async ({ page, context }) => {
  await recordLastSet(page, context, 'After the final set, walk easily for 2 minutes.', 'cool down')
  const dock = page.getByRole('region', { name: 'Cooldown controls' })
  await expect(dock.getByRole('timer')).toHaveText('2:00')
  await expect(page.getByText('Walk easily for 2 minutes.', { exact: true })).toBeVisible()
  await noHorizontalOverflow(page)
  await dock.getByRole('button', { name: 'Skip and save' }).click()
  await expect(page.getByRole('heading', { name: 'Practice complete' })).toBeVisible()
  await expect(page.getByLabel('Recorded work')).toContainText('Cooldown skipped')
  await expect(page.getByLabel('Recorded work')).toContainText('3Reps recorded')
})

test('cooldown resumes after navigation and reload, and saves only when asked', async ({ page, context }) => {
  await recordLastSet(page, context, 'After the final set, walk easily for 5 seconds.', 'cool down')
  const button = name => page.getByRole('button', { name, exact: true })
  const dock = page.getByRole('region', { name: 'Cooldown controls' })
  await button('Start cooldown').click()
  await button('Back to practice, keeping your progress').click()
  await expect(page.getByRole('article', { name: 'Practice in progress' })).toContainText('Cooldown')
  await button('Continue practice').click()
  await button('Pause').click()
  await expect(button('Resume')).toBeVisible()
  const left = await dock.getByRole('timer').innerText()
  await page.reload()
  await expect(dock.getByRole('timer')).toHaveText(left)
  await button('Resume').click()
  await expect(dock.getByRole('timer')).toHaveText('0:00')
  await button('Save practice').click()
  await expect(page.getByLabel('Recorded work')).toContainText('Cooldown · 0:05')
  await button('View history').click()
  await page.getByRole('button', { name: /Synthetic assigned practice/ }).first().click()
  await expect(page.getByRole('dialog')).toContainText('Cooldown · 0:05')
})

test('a practice without a cooldown goes straight from the last set to recap', async ({ page, context }) => {
  await recordLastSet(page, context, 'Finish with a shot.', 'finish')
  await expect(page.getByRole('heading', { name: 'Practice complete' })).toBeVisible()
  await expect(page.getByLabel('Recorded work')).not.toContainText('Cooldown')
})

test('undo from the cooldown offer returns to the final set before saving', async ({ page, context }) => {
  await recordLastSet(page, context, 'After the final set, walk easily for 2 minutes.', 'cool down')
  await page.getByRole('button', { name: 'Undo last set' }).click()
  await page.getByRole('button', { name: 'Start set', exact: true }).click()
  await page.getByRole('button', { name: 'Log 3 reps & cool down', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Start cooldown' })).toBeVisible()
})

test('a repeated drill shows the last actual and starts its next set at the prescribed count', async ({ page, context }) => {
  await recordLastSet(page, context, 'Follow the line.', 'finish', 4)
  await page.getByRole('button', { name: 'Back to practice', exact: true }).click()
  await page.getByRole('button', { name: 'Start practice', exact: true }).click()
  const dock = page.getByRole('region', { name: 'Practice controls' })
  await expect(dock).toContainText('Last practice · 4 reps')
  await expect(dock.getByRole('spinbutton', { name: 'Reps to record' })).toHaveValue('3')
  await page.getByRole('button', { name: 'Drill guide' }).click()
  await page.getByRole('button', { name: 'Close dialog' }).click()
  await dock.getByRole('button', { name: 'Add one repetition' }).click()
  await expect(dock.getByRole('spinbutton', { name: 'Reps to record' })).toHaveValue('4')
  await expect(dock).toContainText('Last practice · 4 reps')
  await noHorizontalOverflow(page)
})
