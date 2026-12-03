import { test, expect, catalog, capture, noHorizontalOverflow } from './fixtures.js'
import { observePlayback } from './voice-playback.js'

const controls = page => page.getByRole('region', { name: 'Practice controls' })
const button = (page, name) => page.getByRole('button', { name, exact: true })
const handsFree = page => controls(page).getByRole('button', { name: 'Hands-free sets', exact: true })

async function timedPractice(page, { seconds = 6, rest = 3, sets = 1, bothFeet = false, includeReps = false } = {}) {
  const sample = structuredClone(catalog)
  const practice = sample.assignments.find(item => item.id === sample.currentAssignmentId)
  const [first, reps] = practice.drills
  const timed = { ...first, mode: 'time', durationSec: seconds, restSec: rest, sets, side: bothFeet ? 'each' : 'both' }
  practice.drills = includeReps ? [timed, reps] : [timed]
  await page.route('**/api/catalog', route => route.fulfill({ json: sample }))
  await page.reload()
  await button(page, 'Start practice').click()
  await button(page, 'Pause set').click()
  await expect(controls(page)).toHaveAttribute('data-phase', 'ready')
}

test('the on-device voice guides each foot through rest and waits for the player at a rep drill', async ({ page, context }, testInfo) => {
  const externalRequests = []
  await context.route(url => /^https?:$/.test(url.protocol) && url.hostname !== '127.0.0.1', route => {
    externalRequests.push(route.request().url())
    return route.abort()
  })
  await observePlayback(page)
  await timedPractice(page, { bothFeet: true, includeReps: true })
  const dock = controls(page)
  await expect(handsFree(page)).toHaveAttribute('aria-pressed', 'false')
  await handsFree(page).click()
  await expect(handsFree(page)).toHaveAttribute('aria-pressed', 'true')
  await expect(handsFree(page)).toBeInViewport({ ratio: 1 })
  await expect(button(page, 'Resume set')).toBeInViewport({ ratio: 1 })
  await noHorizontalOverflow(page)
  await capture(page, testInfo, 'hands-free-controls')
  await button(page, 'Resume set').click()
  await expect(dock).toContainText('Left foot')
  await expect.poll(() => page.evaluate(() => window.fieldVoiceBuffers.some(cue => cue.rms > 0.002))).toBe(true)
  await expect(dock).toHaveAttribute('data-phase', 'rest', { timeout: 10_000 })
  await expect(dock).toContainText('Right foot')
  await expect(dock).toHaveAttribute('data-phase', 'working')
  await expect(dock).toContainText('Right foot')
  await expect.poll(() => page.evaluate(() => window.fieldVoiceBuffers.filter(cue => cue.rms > 0.002).length)).toBeGreaterThan(2)
  await expect(dock).toHaveAttribute('data-phase', 'ready', { timeout: 14_000 })
  await expect(button(page, 'Start set')).toBeVisible()
  await expect(handsFree(page)).toHaveCount(0)
  await button(page, 'Start set').click()
  await dock.getByRole('spinbutton', { name: 'Reps to record' }).fill('2')
  await button(page, 'Done').click()
  const recap = page.getByLabel('Recorded work')
  await expect(recap).toContainText('0:12Timed work')
  await expect(recap).toContainText('2Reps recorded')
  await expect(page.getByLabel('Drill summary')).toContainText('2 / 2')
  expect(externalRequests).toEqual([])
  await capture(page, testInfo, 'hands-free-recorded-work')
})

test('backgrounding a guided set stops the clock and a manual resume still asks what was completed', async ({ page }) => {
  await observePlayback(page)
  await timedPractice(page, { seconds: 5 })
  const dock = controls(page)
  await handsFree(page).click()
  await expect(handsFree(page)).toHaveAttribute('aria-pressed', 'true')
  await button(page, 'Resume set').click()
  await expect.poll(() => page.evaluate(() => window.fieldVoiceBuffers.length)).toBeGreaterThan(0)
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await expect(dock).toHaveAttribute('data-phase', 'ready')
  const paused = await dock.getByRole('timer').innerText()
  const lastCue = await page.evaluate(() => window.fieldVoiceBuffers.length)
  await page.waitForTimeout(5500) // Longer than this set's entire prescription.
  await page.evaluate(() => {
    delete document.visibilityState
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await expect(handsFree(page)).toHaveAttribute('aria-pressed', 'false')
  await expect(dock.getByRole('timer')).toHaveText(paused)
  expect(await page.evaluate(() => window.fieldVoiceBuffers.length)).toBe(lastCue)
  await button(page, 'Resume set').click()
  await expect(dock).toHaveAttribute('data-phase', 'review', { timeout: 9000 })
  await expect(dock.getByRole('spinbutton', { name: 'Seconds actually completed' })).toHaveValue('5')
  await expect(page.getByRole('heading', { name: 'Practice complete' })).toHaveCount(0)
})

test('a phone without audio can still record the actual time manually', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'AudioContext', { configurable: true, value: undefined })
    Object.defineProperty(window, 'webkitAudioContext', { configurable: true, value: undefined })
  })
  await timedPractice(page, { seconds: 3 })
  await handsFree(page).click()
  await expect(handsFree(page)).toHaveAttribute('aria-pressed', 'false')
  await expect(handsFree(page)).toContainText(/voice unavailable/i)
  await button(page, 'Resume set').click()
  const actual = controls(page).getByRole('spinbutton', { name: 'Seconds actually completed' })
  await expect(actual).toHaveValue('3')
  await actual.fill('2')
  await button(page, 'Confirm time').click()
  await expect(page.getByLabel('Recorded work')).toContainText('0:02Timed work')
})

test('a temporarily unavailable voice download can be retried from the same paused set', async ({ page }) => {
  await observePlayback(page)
  await timedPractice(page)
  const dock = controls(page)
  const paused = await dock.getByRole('timer').innerText()
  await page.route(url => url.pathname.endsWith('.wasm') && !url.searchParams.has('import'), async route => {
    // Keep integrity valid to isolate the HTTP outage from a corrupt payload.
    const original = await route.fetch()
    await route.fulfill({ response: original, status: 503 })
  }, { times: 1 })
  await handsFree(page).click()
  await expect(handsFree(page)).toContainText(/voice unavailable/i)
  await expect(handsFree(page)).toHaveAttribute('aria-pressed', 'false')
  await expect(dock.getByRole('timer')).toHaveText(paused)
  await handsFree(page).click()
  await expect(handsFree(page)).toHaveAttribute('aria-pressed', 'true')
  await button(page, 'Resume set').click()
  await expect.poll(() => page.evaluate(() => window.fieldVoiceBuffers.some(cue => cue.rms > 0.002))).toBe(true)
})

test('turning guidance off during rest waits for Start and the final guided set waits for Finish', async ({ page }) => {
  await timedPractice(page, { seconds: 3, rest: 4, sets: 2 })
  const dock = controls(page)
  await handsFree(page).click()
  await expect(handsFree(page)).toHaveAttribute('aria-pressed', 'true')
  await button(page, 'Resume set').click()
  await expect(dock).toHaveAttribute('data-phase', 'rest')
  await handsFree(page).click()
  await expect(handsFree(page)).toHaveAttribute('aria-pressed', 'false')
  await expect(dock).toHaveAttribute('data-phase', 'ready')
  await expect(button(page, 'Start set')).toBeEnabled()
  await handsFree(page).click()
  await expect(handsFree(page)).toHaveAttribute('aria-pressed', 'true')
  await button(page, 'Start set').click()
  await expect(dock).toHaveAttribute('data-phase', 'complete')
  await expect(page.getByLabel('Recorded work')).toHaveCount(0)
  await button(page, 'Finish practice').click()
  await expect(page.getByLabel('Recorded work')).toContainText('0:06Timed work')
  await expect(page.getByLabel('Drill summary')).toContainText('2 / 2')
})
