import { test, expect, catalog, noHorizontalOverflow, capture } from './fixtures.js'
import { createAssignment, changeAssignment } from '../src/assignments/model.js'

test('coach assignment stays with practice through local save, explicit sharing, feedback and a fresh repeat', async ({
  page
}, testInfo) => {
  let records = []
  let failSubmission = true
  const requests = []
  await page.route('**/api/*/assignments', async (route) => {
    const coach = route.request().url().includes('/coach/')
    if (route.request().method() === 'GET') return route.fulfill({ json: { records } })
    const input = route.request().postDataJSON()
    requests.push(input)
    if (input.action === 'submit' && failSubmission) {
      failSubmission = false
      return route.fulfill({ status: 503, json: { error: 'Connection interrupted. Try again.' } })
    }
    if (input.action === 'create')
      records.unshift({ ...createAssignment(input, 'coach-test'), coachEmail: 'coach@example.com' })
    else
      records = records.map((record) =>
        record.id === input.id ? changeAssignment(record, input, coach ? 'coach' : 'player') : record
      )
    await route.fulfill({ json: { ok: true } })
  })
  await page.goto('/#/assignments-coach')
  await page.getByRole('button', { name: 'Assign practice', exact: true }).click()
  await page.getByRole('textbox', { name: 'Player email', exact: true }).fill('player@example.com')
  await page
    .getByRole('combobox', { name: 'Practice', exact: true })
    .selectOption({ label: `${catalog.assignments[0].title} · 2026-11-04` })
  await page.getByRole('button', { name: 'Send assignment', exact: true }).click()
  await expect(page.getByRole('article', { name: catalog.assignments[0].title })).toBeVisible()
  await page.getByRole('link', { name: 'Practice', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Accept assignment', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Start practice', exact: true })).toHaveCount(0)
  await page.getByRole('button', { name: 'Accept assignment', exact: true }).click()
  const start = page.getByRole('button', { name: 'Start practice', exact: true })
  const find = page.getByRole('button', { name: 'Find a practice', exact: true })
  await expect(start.or(find)).toHaveText(['Start practice', 'Find a practice'])
  await expect(start).toHaveClass(/qt-button--primary/)
  await expect(find).not.toHaveClass(/qt-button--primary/)
  await start.click()
  await page.getByRole('button', { name: 'Quit practice', exact: true }).click()
  await page.getByRole('button', { name: 'Save and leave', exact: true }).click()
  const continuePractice = page.getByRole('button', { name: 'Continue practice', exact: true })
  await expect(continuePractice).toBeVisible()
  const coachAssignments = page.getByRole('button', { name: 'Coach assignments · 1', exact: true })
  await coachAssignments.click()
  expect(requests.filter((r) => r.action === 'submit')).toHaveLength(0)
  await page
    .getByRole('textbox', { name: 'Note to coach (optional)', exact: true })
    .fill('Synthetic partial session — no athletic work performed.')
  await page.getByRole('button', { name: 'Send to coach', exact: true }).click()
  await expect(page.getByText('Connection interrupted. Try again.', { exact: true })).toBeVisible()
  await expect(page.getByRole('textbox', { name: 'Note to coach (optional)', exact: true })).toHaveValue(
    'Synthetic partial session — no athletic work performed.'
  )
  await page.getByRole('button', { name: 'Send to coach', exact: true }).click()
  await expect.poll(() => records[0].status).toBe('submitted')
  await expect(continuePractice).toBeVisible()
  expect(records[0].result.rows.filter((r) => r.status === 'done')).toHaveLength(0)
  await page.goto('/#/assignments-coach')
  await page
    .getByRole('textbox', { name: 'Feedback (optional)', exact: true })
    .fill('Keep the touches close before adding speed.')
  await page.getByRole('button', { name: 'Send feedback', exact: true }).click()
  await expect(page.getByText('Keep the touches close before adding speed.', { exact: true })).toBeVisible()
  await capture(page, testInfo, 'coach-player-result')
  await page.getByRole('button', { name: 'Assign again', exact: true }).click()
  await page.getByRole('button', { name: 'Send assignment', exact: true }).click()
  await expect.poll(() => records.length).toBe(2)
  await page.goto('/#/today')
  await expect(continuePractice).toBeVisible()
  await coachAssignments.click()
  await page.getByRole('button', { name: 'Accept assignment', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Start practice', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Send to coach', exact: true })).toHaveCount(0)
  await page.getByRole('button', { name: 'Previous sessions · 1', exact: true }).click()
  await expect(
    page
      .getByRole('region', { name: 'Coach assignments', exact: true })
      .getByText('Keep the touches close before adding speed.', { exact: true })
  ).toBeVisible()
  await noHorizontalOverflow(page)
  await expect(page.locator('[data-motion-snapshot], .qt-content-enter')).toHaveCount(0)
  await capture(page, testInfo, 'practice-first-feedback-journal')
  await page.reload()
  await expect(continuePractice).toBeVisible()
  await coachAssignments.click()
  await expect(page.getByRole('button', { name: 'Start practice', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Send to coach', exact: true })).toHaveCount(0)
})

test('a first visit can start or open the playbook while coach sign-in stays on demand', async ({ context, page }) => {
  // A fresh tab has no prior successful player login.
  await page.close()
  const fresh = await context.newPage()
  try {
    await fresh.route('**/api/player/assignments', route => route.fulfill({ status: 401, body: '' }))
    await fresh.goto('/')
    const button = name => fresh.getByRole('button', { name, exact: true })
    await expect(button('Start practice')).toBeInViewport()
    await expect(button('Create practice')).toBeInViewport()
    const find = button('Find a practice')
    if (fresh.viewportSize().height >= 740) {
      for (const action of [button('Start practice'), button('Do one drill')]) {
        await expect(action).toBeInViewport({ ratio: 1 })
        await expect.poll(() => action.evaluate(element => {
          const { x, y, width, height } = element.getBoundingClientRect()
          return width >= 44 && height >= 44 && element.contains(
            document.elementFromPoint(x + width / 2, y + height / 2)
          )
        }), 'The full action is visible and its center can receive a tap').toBe(true)
      }
    }
    await find.press('Enter')
    await expect(fresh.getByRole('region', { name: 'Random practice proposal' })).toBeVisible()
    await button('Back').press('Enter')
    await expect(find).toBeVisible()
    await expect(button('Start practice')).toBeEnabled()
    await expect(fresh.getByRole('link', { name: /sign in|reconnect/i })).toHaveCount(0)
    await button('Coach assignments').click()
    await expect(fresh.getByRole('link', { name: 'Sign in for coach assignments' })).toHaveAttribute('href', '/api/player/login')
    await button('My playbook').click()
    await expect(fresh.getByRole('heading', { name: 'My playbook' })).toBeFocused()
    await expect(button('Saved')).toBeInViewport()
    await button('Create practice').click()
    await expect(fresh).toHaveURL(/#\/build$/)
  } finally { await fresh.close() }
})

test('resume wins over a new assignment and an established connection can recover', async ({ page }) => {
  const invitation = {
    ...createAssignment({ email: 'player@example.com', due: null, practice: catalog.assignments[1] }, 'coach-test'),
    coachEmail: 'coach@example.com'
  }
  let mode = 'empty'
  await page.route('**/api/player/assignments', route => {
    if (mode === 'offline') return route.fulfill({ status: 503, body: 'unavailable' })
    if (mode === 'expired') return route.fulfill({ status: 401, body: '' })
    return route.fulfill({ json: { records: mode === 'empty' ? [] : [invitation] } })
  })
  const button = name => page.getByRole('button', { name, exact: true })
  await page.reload()
  await button('Start practice').click()
  mode = 'assigned'
  await button('Back to practice, keeping your progress').click()
  await expect(page.getByRole('article', { name: 'Practice in progress' })).toContainText(catalog.assignments[0].title)
  const resume = button('Continue practice')
  const find = button('Find a practice')
  await expect(resume.or(find)).toHaveText(['Continue practice', 'Find a practice'])
  await expect(resume).toHaveClass(/qt-button--primary/)
  await expect(find).not.toHaveClass(/qt-button--primary/)
  await expect(button('Accept assignment')).toHaveCount(0)
  await button('Do one drill').click()
  await button('Start Synthetic agility steps').click()
  const guard = page.getByRole('dialog').filter({ has: button('Resume open practice') })
  await expect(guard).toBeVisible()
  await guard.getByRole('button', { name: 'Close dialog', exact: true }).click()
  await button('My practices').click()
  await expect(page.getByRole('article', { name: 'Practice in progress' })).toContainText(catalog.assignments[0].title)
  await button('Coach assignments · 1').click()
  await expect(button('Accept assignment')).toBeVisible()
  mode = 'offline'
  await page.reload()
  await expect(button('Continue practice')).toBeVisible()
  await expect(button('Retry connection')).toBeVisible()
  mode = 'expired'
  await button('Retry connection').click()
  await expect(page.getByRole('link', { name: 'Reconnect coach assignments' })).toHaveAttribute('href', '/api/player/login')
  await button('Continue practice').click()
  await expect(page.getByRole('region', { name: 'Practice controls' })).toHaveAttribute('data-phase', 'working')
})
