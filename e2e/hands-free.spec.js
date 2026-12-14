import { readFileSync } from 'node:fs'
import { test, expect, catalog, capture, noHorizontalOverflow } from './fixtures.js'
import { observePlayback } from './voice-playback.js'

const controls = page => page.getByRole('region', { name: 'Practice controls' })
const button = (page, name) => page.getByRole('button', { name, exact: true })
const audioCoach = page => button(page, 'Audio coach')
const repeat = page => button(page, 'Repeat instructions')
const cueCount = page => page.evaluate(() => window.fieldVoiceBuffers.length)
const heard = (page, from = 0) => page.evaluate(
  index => window.fieldVoiceBuffers.slice(index).filter(cue => cue.rms > 0.002), from
)
const transcript = async (page, from = 0) => (await heard(page, from)).map(cue => cue.text).join(' ')
const starts = ['Three.', 'Two.', 'One.', 'Go!']
const finish = 'Full time! Nice work. What was your favorite move today?'
const wasm = url => url.pathname.endsWith('.wasm') && !url.searchParams.has('import')

async function loadPractice(page, sample, action = 'Start practice') {
  await page.route('**/api/catalog', route => route.fulfill({ json: sample }))
  await page.reload()
  await button(page, action).click()
}

async function timedPractice(page, { seconds = 3, rest = 0, bothFeet = false, includeReps = false, pause = true } = {}) {
  const sample = structuredClone(catalog)
  const practice = sample.assignments.find(item => item.id === sample.currentAssignmentId)
  const [first, reps] = practice.drills
  const timed = { ...first, title: 'Close touches', instructions: 'Tap the ball gently.',
    mode: 'time', durationSec: seconds, restSec: rest, side: bothFeet ? 'each' : 'both' }
  practice.drills = includeReps ? [timed, reps] : [timed]
  await loadPractice(page, sample)
  if (pause) {
    await button(page, 'Pause set').click()
    await expect(controls(page)).toHaveAttribute('data-phase', 'ready')
  }
}

async function enableCoach(page) {
  await audioCoach(page).click()
  await expect(audioCoach(page)).toHaveAttribute('aria-pressed', 'true')
}

// Record the clock transitions together with the actual last Web Audio buffer.
// The short-lived Go state can otherwise disappear between browser assertions.
async function watchStart(page) {
  await controls(page).evaluate(dock => {
    window.startStages = []
    const observer = new MutationObserver(() => {
      const { coachStage: stage, phase } = dock.dataset
      const spoken = window.fieldVoiceBuffers.at(-1)?.text
      if (stage || window.startStages.length) window.startStages.push({ stage, phase, spoken })
      if (phase === 'working' && window.startStages.length) {
        window.startStages.at(-1).time = dock.querySelector('[role="timer"]')?.textContent
        observer.disconnect()
      }
    })
    observer.observe(dock, { attributes: true, attributeFilter: ['data-coach-stage', 'data-phase'] })
  })
}

test('public Toe Taps plays neural instructions before the count and the clock starts on Go', async ({ page }, testInfo) => {
  await observePlayback(page)
  const downloads = []
  page.on('request', request => { if (wasm(new URL(request.url()))) downloads.push(request.url()) })
  const { practices } = JSON.parse(readFileSync(new URL('../public/practice-additions.json', import.meta.url)))
  const sample = structuredClone(catalog)
  sample.assignments[0].drills = [practices.flatMap(p => p.assignment.drills).find(d => d.title === 'Toe Taps')]
  await loadPractice(page, sample)
  await watchStart(page)
  await enableCoach(page)
  const dock = controls(page)
  await expect(dock).toHaveAttribute('data-coach-stage', 'listen')
  await expect(dock).toHaveAttribute('data-phase', 'ready')
  await expect(dock).toContainText('0:45')
  await expect(dock).toContainText('Starts on Go')
  await expect(button(page, 'Pause instructions')).toBeInViewport()
  await expect(repeat(page)).toBeInViewport()
  await expect.poll(() => transcript(page)).toMatch(/toe taps.*45 seconds.*switching feet/i)
  await noHorizontalOverflow(page)
  await capture(page, testInfo, 'audio-coach-listen')
  await expect(dock).toHaveAttribute('data-phase', 'working', { timeout: 18_000 })
  const cues = await heard(page)
  expect(cues.map(cue => cue.text)).toEqual([expect.stringMatching(/toe taps/i), ...starts])
  expect(cues.every(cue => cue.source === 'neural')).toBe(true)
  expect(cues.slice(1).every(cue => cue.duration < 0.9)).toBe(true)
  expect(cues[0].stopped).toBeFalsy()
  expect(downloads).toEqual([])
  const stages = await page.evaluate(() => window.startStages)
  expect(stages.filter(s => ['3', '2', '1'].includes(s.stage))).toEqual(
    starts.slice(0, 3).map((spoken, i) => ({ stage: String(3 - i), phase: 'ready', spoken }))
  )
  expect(stages.at(-1)).toMatchObject({ phase: 'working', spoken: 'Go!', time: '0:45' })
  expect(stages.some(s => s.stage === 'go')).toBe(true)
  await expect(dock.getByRole('button', { name: /^(Log|Done|Finish)/ })).toHaveCount(0)
  await expect(dock.getByRole('timer')).toHaveText(/0:4[0-4]/)
})

test('a paused set waits for Resume, then both feet and rest run automatically until a rep count needs Done', async ({ page, context }, testInfo) => {
  const externalRequests = []
  await context.route(url => /^https?:$/.test(url.protocol) && url.hostname !== '127.0.0.1', route => {
    externalRequests.push(route.request().url())
    return route.abort()
  })
  await observePlayback(page)
  await timedPractice(page, { bothFeet: true, includeReps: true, rest: 3 })
  const dock = controls(page)
  await enableCoach(page)
  await expect(button(page, 'Resume set')).toBeInViewport({ ratio: 1 })
  await button(page, 'Field settings').click()
  await expect(page.getByRole('button', { name: /Auto-start timed drills/ })).toHaveCount(0)
  await button(page, 'Close dialog').click()
  expect(await cueCount(page)).toBe(0)
  await button(page, 'Resume set').click()
  await expect.poll(() => transcript(page)).toMatch(/left foot.*tap the ball/i)
  expect((await heard(page))[0].source).toBe('flite')
  await expect(dock).toHaveAttribute('data-phase', 'rest', { timeout: 15_000 })
  await expect(dock).toContainText('Right foot')
  await expect(button(page, 'Skip rest')).toBeVisible()
  await expect.poll(() => transcript(page)).toMatch(/go! rest.*right foot.*tap the ball/i)
  await expect(dock).toHaveAttribute('data-phase', 'working', { timeout: 12_000 })
  await expect(dock).toContainText('Right foot')
  await expect(dock).toHaveAttribute('data-phase', 'rest')
  await button(page, 'Skip rest').click()
  await expect.poll(() => transcript(page)).toMatch(/synthetic passing count.*3 reps.*tap done/i)
  expect((await heard(page)).filter(cue => cue.text === 'Go!')).toHaveLength(2)
  await dock.getByRole('spinbutton', { name: 'Reps to record' }).fill('2')
  await button(page, 'Done · 2 reps').click()
  const recap = page.getByLabel('Recorded work')
  await expect(recap).toContainText('0:06Timed work')
  await expect(recap).toContainText('2Reps recorded')
  await expect(page.getByLabel('Drill summary')).toContainText('2 / 2')
  expect(externalRequests).toEqual([])
  await capture(page, testInfo, 'hands-free-recorded-work')
})

test('Start with audio briefs each timed drill before Go and saves the last interval automatically', async ({ page }) => {
  await observePlayback(page)
  const sample = structuredClone(catalog)
  const practice = sample.assignments[0]
  const timed = { ...practice.drills[0], mode: 'time', durationSec: 2, restSec: 0 }
  practice.drills = [
    { ...timed, title: 'Close touches', instructions: 'Tap the ball gently.' },
    { ...timed, id: 'return', title: 'Ball rolls', instructions: 'Roll the ball back.' }
  ]
  await loadPractice(page, sample, 'Start with audio')
  await expect(audioCoach(page)).toHaveAttribute('aria-pressed', 'true')
  await expect(controls(page)).toHaveAttribute('data-phase', 'ready')
  await expect(controls(page)).toHaveAttribute('data-coach-stage', 'listen')
  await expect(controls(page)).toContainText('0:02')
  await expect.poll(() => transcript(page)).toMatch(/tap the ball/i)
  await repeat(page).click()
  await expect.poll(() => transcript(page)).toMatch(/tap the ball.*tap the ball/i)
  expect((await heard(page))[0].stopped).toBe(true)
  await expect(page.getByRole('heading', { name: 'Ball rolls', exact: true })).toBeVisible({ timeout: 15_000 })
  await expect(controls(page)).toHaveAttribute('data-coach-stage', 'listen')
  await expect.poll(() => transcript(page)).toMatch(/go! ball rolls.*roll the ball back/i)
  await expect(page.getByLabel('Recorded work')).toContainText('0:04Timed work', { timeout: 15_000 })
  await expect.poll(() => transcript(page)).toContain(finish)
  expect((await heard(page)).slice(2).map(cue => cue.text)).toEqual([
    ...starts, expect.stringMatching(/ball rolls/i), ...starts, finish
  ])
})

test('warm-up and cooldown count in around a rep drill, and Repeat keeps the edited rep count', async ({ page }, testInfo) => {
  await observePlayback(page)
  const sample = structuredClone(catalog)
  const practice = sample.assignments[0]
  practice.note = 'Warm up for 60 seconds with easy marching. After the final set, walk easily for 3 seconds.'
  const drill = practice.drills[1]
  drill.title = 'Glute bridges'
  drill.instructions = 'Lie on your back with feet flat. Lift your hips. Hold for 2 seconds, then lower slowly.'
  practice.drills = [drill]
  await loadPractice(page, sample)
  await enableCoach(page)
  await expect.poll(() => transcript(page), { timeout: 12_000 }).toMatch(/easy marching.*three\. two\. one\. go!/i)
  await button(page, 'Skip to set 1').click()
  await expect.poll(() => transcript(page)).toMatch(/glute bridges.*lift your hips.*2 seconds.*tap done/i)
  const actual = controls(page).getByRole('spinbutton', { name: 'Reps to record' })
  await actual.fill('2')
  await noHorizontalOverflow(page)
  await capture(page, testInfo, 'audio-coach-reps')
  const beforeRepeat = await cueCount(page)
  await repeat(page).click()
  await expect.poll(() => transcript(page, beforeRepeat)).toMatch(/2 seconds/i)
  await expect(actual).toHaveValue('2')
  await button(page, 'Done · 2 reps').click()
  await expect.poll(() => transcript(page)).toMatch(/walk easily/i)
  await expect(page.getByLabel('Recorded work')).toContainText('2Reps recorded', { timeout: 15_000 })
  await expect(page.getByLabel('Recorded work')).toContainText('Cooldown · 0:03')
  await expect.poll(() => transcript(page)).toContain(finish)
  expect((await heard(page)).slice(-5).map(cue => cue.text)).toEqual([...starts, finish])
  await expect(audioCoach(page)).toHaveCount(0)
})

test('a guided free-play round stops for help and Repeat while paused never authorizes Go', async ({ page }) => {
  await observePlayback(page)
  const sample = structuredClone(catalog)
  const practice = sample.assignments[0]
  const drill = practice.drills[0]
  drill.instructions = 'Roll the ball under your foot, then turn and dribble it back to the first cone.'
  practice.drills = [drill]
  await loadPractice(page, sample)
  await enableCoach(page)
  await expect.poll(() => transcript(page)).toMatch(/one minute.*roll the ball/i)
  await button(page, 'Drill guide').click()
  await expect.poll(() => page.evaluate(() => window.fieldVoiceBuffers.at(-1)?.stopped)).toBe(true)
  await button(page, 'Close dialog').click()
  await expect(button(page, 'Resume drill timer')).toBeVisible()
  const paused = await controls(page).getByRole('timer').innerText()
  const beforeRepeat = await cueCount(page)
  await repeat(page).click()
  await expect.poll(() => transcript(page, beforeRepeat)).toMatch(/roll the ball/i)
  await expect(controls(page).getByRole('timer')).toHaveText(paused)
  await audioCoach(page).click()
  await expect.poll(() => page.evaluate(() => window.fieldVoiceBuffers.at(-1)?.stopped)).toBe(true)
  await expect(audioCoach(page)).toHaveAttribute('aria-pressed', 'false')
  await expect(repeat(page)).toHaveCount(0)
  await expect(button(page, 'Finish practice')).toBeEnabled()
  await expect(page.getByLabel('Recorded work')).toHaveCount(0)
})

test('repeating during work preserves the time, and pausing instructions cancels the next start', async ({ page }) => {
  await observePlayback(page)
  await timedPractice(page, { seconds: 8, pause: false })
  await enableCoach(page)
  const dock = controls(page)
  await expect(dock).toHaveAttribute('data-phase', 'working', { timeout: 12_000 })
  await expect(dock.getByRole('timer')).toHaveText(/0:0[67]/)
  const before = await cueCount(page)
  await repeat(page).click()
  await expect.poll(() => transcript(page, before)).toMatch(/tap the ball/i)
  await expect(dock).toHaveAttribute('data-phase', 'ready')
  await button(page, 'Pause instructions').click()
  await expect(button(page, 'Resume set')).toBeVisible()
  const remaining = await dock.getByRole('timer').innerText()
  expect(remaining).toMatch(/0:0[67]/)
  await watchStart(page)
  await button(page, 'Resume set').click()
  await expect(dock).toHaveAttribute('data-coach-stage', 'listen')
  await expect(dock).toHaveAttribute('data-phase', 'working', { timeout: 12_000 })
  expect((await heard(page, before)).filter(cue => cue.text === 'Go!')).toHaveLength(1)
  expect(await page.evaluate(() => window.startStages.at(-1).time)).toBe(remaining)
})

test('backgrounding a guided set stops the clock and a manual resume waits for the player to log it', async ({ page }) => {
  await observePlayback(page)
  await timedPractice(page, { pause: false })
  const dock = controls(page)
  await enableCoach(page)
  await expect(dock).toHaveAttribute('data-phase', 'working', { timeout: 12_000 })
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await expect(dock).toHaveAttribute('data-phase', 'ready')
  const paused = await dock.getByRole('timer').innerText()
  const lastCue = await cueCount(page)
  await page.waitForTimeout(3500) // Longer than this set's entire prescription.
  await page.evaluate(() => {
    delete document.visibilityState
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await expect(audioCoach(page)).toHaveAttribute('aria-pressed', 'false')
  await expect(dock.getByRole('timer')).toHaveText(paused)
  expect(await cueCount(page)).toBe(lastCue)
  await button(page, 'Resume set').click()
  await expect(dock).toHaveAttribute('data-phase', 'review')
  await expect(button(page, 'Log 3 sec & finish')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Practice complete' })).toHaveCount(0)
})

test('a phone without audio can still record the actual time manually', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'AudioContext', { configurable: true, value: undefined })
    Object.defineProperty(window, 'webkitAudioContext', { configurable: true, value: undefined })
  })
  await timedPractice(page)
  await audioCoach(page).click()
  await expect(audioCoach(page)).toHaveAttribute('aria-pressed', 'false')
  await expect(audioCoach(page)).toContainText(/voice unavailable/i)
  await button(page, 'Resume set').click()
  await expect(controls(page)).toHaveAttribute('data-phase', 'review')
  await button(page, 'Log 3 sec & finish').click()
  await expect(page.getByLabel('Recorded work')).toContainText('0:03Timed work')
})

test('an unavailable custom briefing can be retried on the same paused set without losing time', async ({ page }) => {
  await observePlayback(page)
  await timedPractice(page)
  const dock = controls(page)
  const paused = await dock.getByRole('timer').innerText()
  await page.route(wasm, async route => {
    // Keep integrity valid to isolate the HTTP outage from a corrupt payload.
    const original = await route.fetch()
    await route.fulfill({ response: original, status: 503 })
  }, { times: 1 })
  await enableCoach(page)
  await button(page, 'Resume set').click()
  await expect(audioCoach(page)).toContainText(/voice unavailable/i)
  await expect(audioCoach(page)).toHaveAttribute('aria-pressed', 'false')
  await expect(dock.getByRole('timer')).toHaveText(paused)
  expect(await cueCount(page)).toBe(0)
  await enableCoach(page)
  await button(page, 'Resume set').click()
  await expect.poll(() => transcript(page)).toMatch(/tap the ball/i)
  expect((await heard(page))[0].source).toBe('flite')
})

test('turning the coach off during rest after reps switches the next drill back to a manual start', async ({ page }) => {
  await observePlayback(page)
  const sample = structuredClone(catalog)
  const practice = sample.assignments[0]
  const [touches, reps] = practice.drills
  practice.drills = [{ ...reps, restSec: 3 }, { ...touches, mode: 'time', durationSec: 15, restSec: 0 }]
  await loadPractice(page, sample)
  const dock = controls(page)
  await enableCoach(page)
  await button(page, 'Done · 3 reps').click()
  await expect(dock).toHaveAttribute('data-phase', 'rest')
  await audioCoach(page).click()
  await expect(audioCoach(page)).toHaveAttribute('aria-pressed', 'false')
  await expect(dock).toHaveAttribute('data-phase', 'ready')
  await expect(button(page, 'Start set')).toBeEnabled()
  expect(await transcript(page)).not.toContain('Go!')
  await expect(page.getByLabel('Recorded work')).toHaveCount(0)
})
