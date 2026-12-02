import { test, expect, catalog, firstTitle, repsTitle, noHorizontalOverflow } from './fixtures.js'

async function openMix(page) {
  await page.getByRole('button', { name: 'Find a practice', exact: true }).click()
  await page.getByRole('dialog', { name: 'Find a practice' })
    .getByRole('button', { name: 'Surprise me', exact: true }).click()
  const proposal = page.getByRole('region', { name: 'Random practice proposal' })
  await expect(proposal.getByRole('button', { name: 'Start this practice', exact: true })).toBeEnabled()
  await expect(page.getByRole('dialog', { name: 'Choose focus' })).toHaveCount(0)
  return proposal
}

async function pickFocus(page, trigger, skill) {
  await trigger.click()
  const picker = page.getByRole('dialog', { name: 'Choose focus', exact: true })
  await picker.getByRole('button', { name: skill, exact: true }).click()
  await expect(picker).toHaveCount(0)
}

test('a player sees which drills train their focus and the time to allow before starting', async ({ page }) => {
  const plan = structuredClone(catalog)
  const [touches, passing] = plan.assignments[0].drills
  const [secondBallDrill, wallDrill] = plan.assignments[1].drills
  Object.assign(touches, { mode: 'time', durationSec: 30, side: 'each', restSec: 60 })
  Object.assign(secondBallDrill, { title: 'Synthetic cone control', mode: 'time', durationSec: 60, restSec: 60 })
  secondBallDrill.metadata.tags = ['futbol:ball-control']
  passing.restSec = 60
  plan.assignments[1].drills = [secondBallDrill, wallDrill]
  await page.route('**/api/catalog', route => route.fulfill({ json: plan }))
  await page.reload()

  const proposal = await openMix(page)
  const setup = page.getByRole('button', { name: /Your setup/ })
  await setup.click()
  await page.getByRole('checkbox', { name: 'Only drills with a demonstration' }).check()
  await setup.click()
  const chooseFocus = page.getByRole('button', { name: 'Choose focus', exact: true })
  const drillNames = proposal.locator('.pb-drill-name strong')
  const initialDrills = await drillNames.allTextContents()
  await chooseFocus.focus()
  await chooseFocus.press('Enter')
  const focusOptions = page.getByRole('dialog', { name: 'Choose focus' })
  await expect(focusOptions).toBeVisible()
  await expect(focusOptions.getByRole('button', { name: 'Endurance', exact: true })).toHaveCount(0)
  await focusOptions.getByRole('button', { name: 'More skills' }).click()
  await expect(focusOptions.getByRole('button', { name: 'Endurance', exact: true })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(chooseFocus).toBeFocused()
  await expect(drillNames).toHaveText(initialDrills)
  await pickFocus(page, chooseFocus, 'Ball control')
  await expect(proposal.getByRole('heading', { name: 'Ball control mix' })).toBeVisible()
  await expect(proposal.getByText('2 of 3 drills train ball control', { exact: true })).toBeVisible()
  const drills = proposal.getByRole('list', { name: 'Drills in this practice' })
  for (const name of [firstTitle, secondBallDrill.title]) {
    const row = drills.getByRole('listitem').filter({ hasText: name })
    await expect(row.getByText('Ball control', { exact: true })).toBeVisible()
    await expect(row.getByRole('button', { name: `Instructions for ${name}`, exact: true }))
      .toHaveAccessibleDescription('Ball control')
  }
  const passingRow = drills.getByRole('listitem').filter({ hasText: repsTitle })
  await expect(passingRow).toBeVisible()
  await expect(passingRow.getByText('Ball control', { exact: true })).toHaveCount(0)
  // Two minutes of timed work, three minutes of rest, plus self-timed repetitions.
  const start = proposal.getByRole('button', { name: 'Start this practice', exact: true })
  await start.scrollIntoViewIfNeeded()
  await expect(proposal.getByText(/at least 5 min/i)).toBeInViewport()
  await noHorizontalOverflow(page)

  await setup.click()
  await page.getByRole('combobox', { name: 'How many drills?' }).selectOption('2')
  await setup.click()
  await expect(proposal.getByText('Both drills train ball control', { exact: true })).toBeVisible()
  await expect(drills.getByText(repsTitle, { exact: true })).toHaveCount(0)
  await expect(drills.getByRole('listitem')).toHaveCount(2)
  await start.scrollIntoViewIfNeeded()
  await expect(proposal.getByText(/(?:about )?4 min(?:\b|$)/i)).toBeInViewport()
  await expect(proposal).not.toContainText(/at least/i)
  const firstDrill = await drills.locator('.pb-drill-name strong').first().innerText()
  await start.click()
  await expect(page.getByRole('heading', { name: firstDrill, exact: true, level: 1 })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Practice controls' })).toHaveAttribute('data-phase', 'working')
})

test('a player can change the focus or fix their setup when no focused drill fits', async ({ page }) => {
  const proposal = await openMix(page)
  const button = name => page.getByRole('button', { name, exact: true })
  const setup = page.getByRole('button', { name: /Your setup/ })
  await setup.click()
  await page.getByRole('checkbox', { name: 'Only drills with a demonstration' }).check()
  await page.getByRole('combobox', { name: 'How many drills?' }).selectOption('1')
  await setup.click()
  await pickFocus(page, button('Choose focus'), 'First touch')
  await expect(page.getByText('No matching drills', { exact: true })).toBeVisible()
  await expect(page.getByRole('region', { name: 'No matching drills' })).toContainText(/wall/i)
  await expect(proposal).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Start this practice', disabled: false })).toHaveCount(0)

  await pickFocus(page, button('Change focus'), 'Ball control')
  await expect(proposal).toContainText(firstTitle)
  await expect(proposal.getByText('Self-paced', { exact: true }).first()).toBeVisible()
  await pickFocus(page, button('Change focus, Ball control'), 'First touch')
  await button('Change setup').click()
  await expect(page.getByRole('checkbox', { name: 'Only drills with a demonstration' })).toBeChecked()
  await page.getByRole('checkbox', { name: 'wall', exact: true }).check()
  await setup.click()
  await expect(proposal.getByRole('heading', { name: 'First touch mix' })).toBeVisible()
  await expect(button('Shuffle again')).toBeDisabled()
  const wall = 'Synthetic wall required'
  await expect(proposal.getByText(wall, { exact: true })).toBeVisible()
  await noHorizontalOverflow(page)
  await button('Start this practice').click()
  await expect(page.getByRole('heading', { name: wall, exact: true, level: 1 })).toBeVisible()
})
