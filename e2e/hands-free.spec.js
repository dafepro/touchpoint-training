import { test, expect, catalog, capture, noHorizontalOverflow } from './fixtures.js'
import { observePlayback } from './voice-playback.js'

const controls = page => page.getByRole('region', { name: 'Practice controls' })
const button = (page, name) => page.getByRole('button', { name, exact: true })
const audioCoach = page => button(page, 'Audio coach')
const repeat = page => button(page, 'Repeat instructions')
const transcript = (page, from = 0) => page.evaluate(
  index => window.fieldVoiceBuffers.slice(index).filter(cue => cue.rms > 0.002).map(cue => cue.text).join(' '), from
)
const cueCount = page => page.evaluate(() => window.fieldVoiceBuffers.length)

async function loadPractice(page, sample) {
  await page.route('**/api/catalog', route => route.fulfill({ json: sample }))
  await page.reload()
  await button(page, 'Start practice').click()
}

async function timedPractice(page, { seconds = 6, rest = 3, sets = 1, bothFeet = false, includeReps = false } = {}) {
  const sample = structuredClone(catalog)
  const practice = sample.assignments.find(item => item.id === sample.currentAssignmentId)
  const [first, reps] = practice.drills
  const timed = { ...first, mode: 'time', durationSec: seconds, restSec: rest, sets, side: bothFeet ? 'each' : 'both' }
  practice.drills = includeReps ? [timed, reps] : [timed]
  await loadPractice(page, sample)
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
  await timedPractice(page, { bothFeet: true, includeReps: true, rest: 5 })
  const dock = controls(page)
  await expect(audioCoach(page)).toHaveAttribute('aria-pressed', 'false')
  await audioCoach(page).click()
  await expect(audioCoach(page)).toHaveAttribute('aria-pressed', 'true')
  await expect(audioCoach(page)).toBeInViewport({ ratio: 1 })
  await expect(button(page, 'Resume set')).toBeInViewport({ ratio: 1 })
  await noHorizontalOverflow(page)
  await capture(page, testInfo, 'hands-free-controls')
  await button(page, 'Resume set').click()
  await expect(dock).toContainText('Left foot')
  await expect.poll(() => transcript(page)).toMatch(/left foot/i)
  await expect(dock).toHaveAttribute('data-phase', 'rest', { timeout: 10_000 })
  await expect(dock).toContainText('Right foot')
  await expect(dock).toHaveAttribute('data-phase', 'working')
  await expect(dock).toContainText('Right foot')
  await expect.poll(() => transcript(page)).toMatch(/left foot.*rest.*right foot/i)
  expect(await transcript(page)).toMatch(/three\. two\. one\./i)
  await expect(dock).toHaveAttribute('data-phase', 'ready', { timeout: 14_000 })
  await expect(button(page, 'Start set')).toBeVisible()
  await expect(audioCoach(page)).toHaveAttribute('aria-pressed', 'true')
  await expect.poll(() => transcript(page)).toMatch(/synthetic passing count/i)
  await button(page, 'Start set').click()
  await expect.poll(() => transcript(page)).toMatch(/(3|three) reps/i)
  await dock.getByRole('spinbutton', { name: 'Reps to record' }).fill('2')
  await button(page, 'Log 2 reps & finish').click()
  const recap = page.getByLabel('Recorded work')
  await expect(recap).toContainText('0:12Timed work')
  await expect(recap).toContainText('2Reps recorded')
  await expect(page.getByLabel('Drill summary')).toContainText('2 / 2')
  expect(externalRequests).toEqual([])
  await capture(page, testInfo, 'hands-free-recorded-work')
})

test('auto-start across timed drills gives the player a setup countdown before starting the next drill', async ({ page }, testInfo) => {
  test.setTimeout(65_000)
  await observePlayback(page)
  const sample = structuredClone(catalog)
  const practice = sample.assignments[0]
  const timed = { mode: 'time', durationSec: 3, restSec: 0 }
  practice.drills = [
    { ...practice.drills[0], ...timed, title: 'Close touches', instructions: 'Tap the ball gently.' },
    { ...practice.drills[0], ...timed, id: 'return', title: 'Ball rolls', instructions: 'Roll the ball back.' },
    { ...practice.drills[0], ...timed, id: 'gates', title: 'Through the gate', instructions: 'Dribble through the gap.' }
  ]
  await loadPractice(page, sample)
  await button(page, 'Pause set').click()
  await audioCoach(page).click()
  await expect(audioCoach(page)).toHaveAttribute('aria-pressed', 'true')
  await button(page, 'Field settings').click()
  const autoStart = page.getByRole('button', { name: /^Auto-start timed drills/ })
  await expect(autoStart).toHaveAttribute('aria-pressed', 'false')
  await autoStart.click()
  await expect(autoStart).toHaveAttribute('aria-pressed', 'true')
  await button(page, 'Close dialog').click()
  await button(page, 'Resume set').click()
  const dock = controls(page)
  await expect(button(page, 'Wait for me')).toBeInViewport()
  await expect(dock).toHaveAttribute('data-phase', 'ready')
  await expect(dock).toContainText('Starts in')
  const setupTimer = dock.getByRole('timer', { name: 'Time until next drill' })
  await expect(setupTimer).toHaveText(/^0:1[0-5]$/)
  await expect(repeat(page)).toHaveCount(0)
  await expect.poll(() => transcript(page)).toMatch(/ball rolls.*roll the ball back/i)
  await noHorizontalOverflow(page)
  await capture(page, testInfo, 'audio-coach-setup')
  await expect(dock).toHaveAttribute('data-phase', 'working', { timeout: 20_000 })
  await expect(page.getByRole('heading', { name: 'Through the gate', exact: true })).toBeVisible()
  await button(page, 'Wait for me').click()
  await expect(dock).toHaveAttribute('data-phase', 'ready')
  await expect(dock).not.toContainText(/Starts in/i)
  await expect(dock.getByRole('timer')).toHaveText('0:03')
  await expect(repeat(page)).toBeVisible()
  await button(page, 'Start set').click()
  await expect(dock).toHaveAttribute('data-phase', 'complete')
  await expect(button(page, 'Finish practice')).toBeEnabled()
  await expect(page.getByLabel('Recorded work')).toHaveCount(0)
  await expect.poll(() => transcript(page)).toMatch(/tap finish to save/i)
  const beforeSave = await cueCount(page)
  await button(page, 'Finish practice').click()
  await expect(page.getByLabel('Recorded work')).toContainText('0:09Timed work')
  await expect.poll(() => transcript(page, beforeSave)).toMatch(/favorite move/i)
})

test('a player can listen through warm-up, hear a hold again, count their own reps and cool down', async ({ page }, testInfo) => {
  await observePlayback(page)
  const sample = structuredClone(catalog)
  const practice = sample.assignments[0]
  practice.note = 'Warm up for 60 seconds with easy marching. After the final set, walk easily for 30 seconds.'
  const drill = practice.drills[1]
  drill.title = 'Glute bridges'
  drill.instructions = 'Lie on your back with feet flat. Lift your hips. Hold for 2 seconds, then lower slowly.'
  practice.drills = [drill]
  await loadPractice(page, sample)
  await audioCoach(page).click()
  await expect.poll(() => transcript(page)).toMatch(/easy marching/i)
  await expect(repeat(page)).toBeInViewport()
  await button(page, 'Skip to set 1').click()
  await expect(audioCoach(page)).toHaveAttribute('aria-pressed', 'true')
  await expect.poll(() => transcript(page)).toMatch(/glute bridges.*lift your hips.*(2|two) seconds/i)
  const actual = controls(page).getByRole('spinbutton', { name: 'Reps to record' })
  await actual.fill('2')
  await noHorizontalOverflow(page)
  await capture(page, testInfo, 'audio-coach-reps')
  const beforeRepeat = await cueCount(page)
  await repeat(page).click()
  await expect.poll(() => transcript(page, beforeRepeat)).toMatch(/(2|two) seconds/i)
  await expect(actual).toHaveValue('2')
  await button(page, 'Log 2 reps & cool down').click()
  await expect(audioCoach(page)).toHaveAttribute('aria-pressed', 'true')
  await button(page, 'Start cooldown').click()
  await expect.poll(() => transcript(page)).toMatch(/walk easily/i)
  const beforeSave = await cueCount(page)
  await button(page, 'Finish and save').click()
  await expect(page.getByLabel('Recorded work')).toContainText('2Reps recorded')
  await expect.poll(() => transcript(page, beforeSave)).toMatch(/favorite move/i)
  await expect(audioCoach(page)).toHaveCount(0)
})

test('self-paced instructions stop for help, replay while paused and stop when switched off', async ({ page }) => {
  await observePlayback(page)
  const sample = structuredClone(catalog)
  const practice = sample.assignments[0]
  const drill = practice.drills[0]
  drill.instructions = 'Roll the ball under your foot, then turn and dribble it back to the first cone.'
  practice.drills = [drill]
  await loadPractice(page, sample)
  await audioCoach(page).click()
  await expect.poll(() => transcript(page)).toMatch(/roll the ball/i)
  await button(page, 'Drill guide').click()
  await expect.poll(() => page.evaluate(() => window.fieldVoiceBuffers.at(-1)?.stopped)).toBe(true)
  await button(page, 'Close dialog').click()
  await expect(button(page, 'Resume practice timer')).toBeVisible()
  const paused = await controls(page).getByRole('timer').innerText()
  const beforeRepeat = await cueCount(page)
  await repeat(page).click()
  await expect.poll(() => transcript(page, beforeRepeat)).toMatch(/roll the ball/i)
  await audioCoach(page).click()
  await expect.poll(() => page.evaluate(() => window.fieldVoiceBuffers.at(-1)?.stopped)).toBe(true)
  await expect(audioCoach(page)).toHaveAttribute('aria-pressed', 'false')
  await expect(repeat(page)).toHaveCount(0)
  await expect(controls(page).getByRole('timer')).toHaveText(paused)
  await expect(button(page, 'Finish practice')).toBeEnabled()
  await expect(page.getByLabel('Recorded work')).toHaveCount(0)
})

test('backgrounding a guided set stops the clock and an observed manual resume waits for the player to log it', async ({ page }) => {
  await observePlayback(page)
  await timedPractice(page, { seconds: 5 })
  const dock = controls(page)
  await audioCoach(page).click()
  await expect(audioCoach(page)).toHaveAttribute('aria-pressed', 'true')
  await button(page, 'Resume set').click()
  await expect.poll(() => cueCount(page)).toBeGreaterThan(0)
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await expect(dock).toHaveAttribute('data-phase', 'ready')
  const paused = await dock.getByRole('timer').innerText()
  const lastCue = await cueCount(page)
  await page.waitForTimeout(5500) // Longer than this set's entire prescription.
  await page.evaluate(() => {
    delete document.visibilityState
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await expect(audioCoach(page)).toHaveAttribute('aria-pressed', 'false')
  await expect(dock.getByRole('timer')).toHaveText(paused)
  expect(await cueCount(page)).toBe(lastCue)
  await button(page, 'Resume set').click()
  await expect(dock).toHaveAttribute('data-phase', 'review', { timeout: 9000 })
  await expect(button(page, 'Log 5 sec & finish')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Practice complete' })).toHaveCount(0)
})

test('a phone without audio can still record the actual time manually', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'AudioContext', { configurable: true, value: undefined })
    Object.defineProperty(window, 'webkitAudioContext', { configurable: true, value: undefined })
  })
  await timedPractice(page, { seconds: 3 })
  await audioCoach(page).click()
  await expect(audioCoach(page)).toHaveAttribute('aria-pressed', 'false')
  await expect(audioCoach(page)).toContainText(/voice unavailable/i)
  await button(page, 'Resume set').click()
  await expect(controls(page)).toHaveAttribute('data-phase', 'review')
  await button(page, 'Log 3 sec & finish').click()
  await expect(page.getByLabel('Recorded work')).toContainText('0:03Timed work')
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
  await audioCoach(page).click()
  await expect(audioCoach(page)).toContainText(/voice unavailable/i)
  await expect(audioCoach(page)).toHaveAttribute('aria-pressed', 'false')
  await expect(dock.getByRole('timer')).toHaveText(paused)
  await audioCoach(page).click()
  await expect(audioCoach(page)).toHaveAttribute('aria-pressed', 'true')
  await button(page, 'Resume set').click()
  await expect.poll(() => page.evaluate(() => window.fieldVoiceBuffers.some(cue => cue.rms > 0.002))).toBe(true)
})

test('turning guidance off during rest waits for Start and the final guided set waits for Finish', async ({ page }) => {
  await timedPractice(page, { seconds: 3, rest: 4, sets: 2 })
  const dock = controls(page)
  await audioCoach(page).click()
  await expect(audioCoach(page)).toHaveAttribute('aria-pressed', 'true')
  await button(page, 'Resume set').click()
  await expect(dock).toHaveAttribute('data-phase', 'rest')
  await audioCoach(page).click()
  await expect(audioCoach(page)).toHaveAttribute('aria-pressed', 'false')
  await expect(dock).toHaveAttribute('data-phase', 'ready')
  await expect(button(page, 'Start set')).toBeEnabled()
  await audioCoach(page).click()
  await expect(audioCoach(page)).toHaveAttribute('aria-pressed', 'true')
  await button(page, 'Start set').click()
  await expect(dock).toHaveAttribute('data-phase', 'complete')
  await expect(page.getByLabel('Recorded work')).toHaveCount(0)
  await button(page, 'Finish practice').click()
  await expect(page.getByLabel('Recorded work')).toContainText('0:06Timed work')
  await expect(page.getByLabel('Drill summary')).toContainText('2 / 2')
})
