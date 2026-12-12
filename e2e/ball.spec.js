import { test, expect } from './fixtures.js'
import { BALL_RADIUS } from '../src/domain/ball-game.js'

test('contact launches the home ball, pull shows force, and a shot scores', async ({ page }, testInfo) => {
  const homeBall = page.getByRole('button', { name: 'Play soccer ball game' })
  const now = Date.now()
  await page.clock.install({ time: now })
  await page.clock.pauseAt(now + 60_000)
  const home = await homeBall.boundingBox()
  await homeBall.click()
  const overlay = page.getByRole('dialog', { name: 'Soccer game' })
  await expect(overlay).toBeVisible()
  await expect
    .poll(() => overlay.evaluate((e) => e.getAnimations().filter((a) => a.playState === 'running').length))
    .toBe(0)
  await expect(page.locator('.pb-night-goal strong')).toHaveText(['0', '0'])
  const bounds = await overlay.boundingBox()
  expect(bounds.width).toBe(page.viewportSize().width)
  expect(bounds.height).toBe(page.viewportSize().height)
  const ball = page.getByRole('button', { name: 'Soccer ball: tap to nudge, pull to aim and kick' })
  // Measure the initial frame before the opening nudge moves the ball.
  const launch = await ball.boundingBox()
  expect(launch.x + launch.width / 2).toBeCloseTo(home.x + home.width / 2, 0)
  expect(launch.y + launch.height / 2).toBeCloseTo(home.y + home.height / 2, 0)
  await page.clock.runFor(480)
  const box = await ball.boundingBox()
  const cx = box.x + box.width / 2,
    cy = box.y + box.height / 2
  expect(Math.hypot(cx - home.x - home.width / 2, cy - home.y - home.height / 2)).toBeGreaterThan(BALL_RADIUS)
  await page.mouse.move(cx, cy)
  await page.mouse.down()
  // Aim at the goal mouth crossing line, one ball radius from the screen edge.
  const dx = bounds.width / 2 - cx,
    dy = BALL_RADIUS - cy
  const length = Math.hypot(dx, dy)
  await page.mouse.move(cx - (dx / length) * 45, cy - (dy / length) * 45, { steps: 3 })
  const arrow = page.locator('.pb-restored-kick-aim')
  await expect(arrow).toBeVisible()
  const short = await arrow.evaluate((e) => parseFloat(e.style.width))
  await page.mouse.move(cx - (dx / length) * 100, cy - (dy / length) * 100, { steps: 6 })
  expect(await arrow.evaluate((e) => parseFloat(e.style.width))).toBeGreaterThan(short)
  await page.screenshot({ path: testInfo.outputPath('kick-arrow-and-nets.png') })
  await page.mouse.up()
  await page.clock.resume()
  await expect(page.locator('.pb-night-goal--blue strong')).toHaveText('1')
  await expect(overlay).toBeVisible()
  await ball.click()
  await expect(overlay).toBeVisible()
  await page.getByRole('button', { name: 'Close soccer game' }).click()
  await expect(overlay).toHaveCount(0)
  await expect(homeBall).toBeFocused()
  // The original pull guide also works before opening the game.
  const parked = await homeBall.boundingBox()
  await page.mouse.move(parked.x + parked.width / 2, parked.y + parked.height / 2)
  await page.mouse.down()
  await page.mouse.move(parked.x + parked.width / 2, parked.y + parked.height / 2 + 80, { steps: 4 })
  await expect(arrow).toBeVisible()
  await page.mouse.up()
  await expect(overlay).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(overlay).toHaveCount(0)
  await expect(homeBall).toBeFocused()
})
