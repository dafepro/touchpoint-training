import { test, expect, catalog, firstTitle, repsTitle, capture, noHorizontalOverflow } from './fixtures.js'

async function openMix(page) {
  await page.getByRole('button', { name: 'Find a practice', exact: true }).click()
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

test('Home offers three playable soccer skills and a balanced pick without opening settings', async ({ page }, testInfo) => {
  const proposal = await openMix(page)
  const start = proposal.getByRole('button', { name: 'Start this practice', exact: true })
  await expect(page.getByRole('heading', { name: 'Find a practice', exact: true })).toBeVisible()
  for (const skill of ['Dribbling', 'Passing', 'Pick for me', 'Shooting']) {
    const pick = page.getByRole('button', { name: skill, exact: true })
    await pick.click()
    await expect(pick).toHaveAttribute('aria-pressed', 'true')
    if (skill !== 'Pick for me') {
      await expect(proposal.getByRole('heading', { name: skill + ' mix', exact: true })).toBeVisible()
      await expect(proposal.getByRole('status')).toContainText(new RegExp(skill, 'i'))
    }
    const requirements = proposal.getByRole('group', { name: 'Practice requirements' })
    await expect(requirements.getByRole('paragraph').first()).toHaveText(/\b(?:min|sec|self-paced)\b/i)
    await expect(requirements).toContainText(/ball|cones|goal|wall|ladder|no equipment/i)
    await expect(start).toBeEnabled()
    await noHorizontalOverflow(page)
  }
  const first = await proposal.locator('.pb-drill-name strong').first().innerText()
  await capture(page, testInfo, 'choose-soccer-skill')
  await start.click()
  await expect(page.getByRole('heading', { name: first, exact: true, level: 1 })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Practice controls' })).toHaveAttribute('data-phase', 'working')
})

test('a player can accept the actual rectangular shooting space directly and see the gear before starting', async ({ page }) => {
  const plan = structuredClone(catalog)
  const shot = plan.assignments[0].drills[0]
  Object.assign(shot, { title: 'Finish through the gate', mode: 'time', durationSec: 60 })
  shot.metadata.tags = ['futbol:shooting']
  shot.metadata.requirements.space = { lengthM: 12, widthM: 8 }
  shot.metadata.requirements.equipment = ['ball', 'cones']
  plan.assignments[0].drills = [shot]
  plan.assignments.length = 1
  await page.route('**/api/catalog', route => route.fulfill({ json: plan }))
  await page.reload()
  const button = name => page.getByRole('button', { name, exact: true })
  const proposal = await openMix(page)
  const setup = page.getByRole('button', { name: /Your setup/ })
  await setup.click()
  await page.getByRole('checkbox', { name: 'Only drills with a demonstration' }).check()
  await page.getByRole('checkbox', { name: 'cones', exact: true }).check()
  await page.getByRole('combobox', { name: 'Clear space', exact: true }).selectOption('3')
  await setup.click()
  await button('Shooting').click()
  await expect(page.getByRole('region', { name: 'No matching drills' })).toBeVisible()
  await expect(proposal).toHaveCount(0)
  await button('Use 12 × 8 m').click()
  await expect(proposal).toContainText(shot.title)
  await expect(proposal).toContainText('12 × 8 m')
  await expect(proposal).toContainText(/cones/i)
  await expect(proposal).toContainText(/1 min/i)
  await proposal.getByRole('button', { name: 'Start this practice', exact: true }).click()
  await expect(page.getByRole('heading', { name: shot.title, level: 1 })).toBeVisible()
})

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
  const chooseFocus = page.getByRole('button', { name: 'More skills', exact: true })
  const drillNames = proposal.locator('.pb-drill-name strong')
  const initialDrills = await drillNames.allTextContents()
  await chooseFocus.focus()
  await chooseFocus.press('Enter')
  const focusOptions = page.getByRole('dialog', { name: 'Choose focus' })
  await expect(focusOptions).toBeVisible()
  await expect(focusOptions.getByRole('button', { name: 'Endurance', exact: true })).toHaveCount(0)
  await focusOptions.getByRole('button', { name: 'All other skills' }).click()
  await expect(focusOptions.getByRole('button', { name: 'Endurance', exact: true })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(focusOptions).toHaveCount(0)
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
  await page.getByRole('combobox', { name: 'Clear space' }).selectOption('12')
  await setup.click()
  await pickFocus(page, button('More skills'), 'First touch')
  await expect(page.getByText('No matching drills', { exact: true })).toBeVisible()
  await expect(page.getByRole('region', { name: 'No matching drills' })).toContainText(/wall/i)
  await expect(proposal).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Start this practice', disabled: false })).toHaveCount(0)

  await pickFocus(page, button('Change focus'), 'Ball control')
  await expect(proposal).toContainText(firstTitle)
  await expect(proposal.getByText('Self-paced', { exact: true }).first()).toBeVisible()
  await pickFocus(page, button('More skills, Ball control'), 'First touch')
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

const swapDrills = [
  { title: 'Cone square', time: 25, sets: 1, dose: '1 × 25 sec' },
  { title: 'Sole rolls', reps: 6, sets: 2, dose: '2 × 6 reps' },
  { title: 'Gate touches', time: 35, sets: 2, dose: '2 × 35 sec' },
  { title: 'Outside cuts', reps: 8, sets: 3, dose: '3 × 8 reps' }
]

async function openVideoMix(page, candidates) {
  const plan = structuredClone(catalog)
  const sample = plan.assignments[0].drills[0]
  plan.assignments[0].drills = candidates.map(({ title, reps, time, sets }, index) => {
    const id = 'e2e-swap-' + index
    return {
      ...sample, id, title, media: { id, status: 'approved', path: '/media/' + id },
      restSec: 10, sets, ...(time ? { mode: 'time', durationSec: time } : { mode: 'reps', reps })
    }
  })
  // Preserve an additional drill whose wall requirement makes it ineligible.
  plan.assignments[1].drills = [plan.assignments[1].drills[1]]
  await page.route('**/api/catalog', route => route.fulfill({ json: plan }))
  await page.reload()
  const proposal = await openMix(page)
  const setup = page.getByRole('button', { name: /Your setup/ })
  await setup.click()
  await page.getByRole('checkbox', { name: 'Only drills with a demonstration' }).check()
  await setup.click()
  await pickFocus(page, page.getByRole('button', { name: 'More skills', exact: true }), 'Ball control')
  await expect(proposal.getByRole('heading', { name: 'Ball control mix' })).toBeVisible()
  return proposal
}

test('a player swaps one drill and reopens either saved version with its original targets', async ({ page }) => {
  const proposal = await openVideoMix(page, swapDrills)
  const button = (scope, name) => scope.getByRole('button', { name, exact: true })
  const names = proposal.locator('.pb-drill-name strong')
  const doses = proposal.locator('.pb-drill-name small')
  await expect(names).toHaveCount(3)
  const original = await names.allTextContents()
  const originalDoses = await doses.allTextContents()
  const target = 1
  const alternative = swapDrills.find(drill => !original.includes(drill.title))
  const edited = original.with(target, alternative.title)
  const editedDoses = originalDoses.with(target, alternative.dose)

  await button(page, 'Save mix').click()
  await expect(button(page, 'Saved to My playbook')).toBeVisible()
  await expect(names).toHaveText(original)
  const swap = button(page, 'Swap a drill')
  await swap.click()
  const lineup = page.getByRole('dialog', { name: 'Swap a drill', exact: true })
  const currentSlot = button(lineup, 'Swap ' + original[target])
  await expect(currentSlot).toHaveAccessibleDescription(originalDoses[target])
  await currentSlot.click()
  const replacements = page.getByRole('dialog', { name: 'Replace drill 2', exact: true })
  await expect(replacements.getByText(original[target] + ' · ' + originalDoses[target], { exact: true })).toBeVisible()
  await expect(replacements.getByRole('button', { name: /^Use / })).toHaveCount(1)
  const use = button(replacements, 'Use ' + alternative.title)
  await expect(use).toHaveAccessibleDescription(alternative.dose)
  await noHorizontalOverflow(page)
  await use.click()
  await expect(replacements).toHaveCount(0)
  await expect(swap).toBeFocused()
  await expect(names).toHaveText(edited)
  await expect(doses).toHaveText(editedDoses)
  await button(page, 'Save mix').click()
  await expect(button(page, 'Saved to My playbook')).toBeVisible()
  await expect(page.getByRole('region', { name: 'Practice controls' })).toHaveCount(0)

  await page.goto('/')
  await button(page, 'My playbook').click()
  const tabs = page.getByRole('group', { name: 'Your practices' })
  await tabs.getByRole('button', { name: /^Recent/ }).click()
  await expect(page.getByRole('heading', { name: 'No recent practices' })).toBeVisible()
  await tabs.getByRole('button', { name: /^Saved/ }).click()
  const saved = page.getByLabel('Saved practices', { exact: true })
  const cards = saved.getByRole('button', { name: /Ball control mix/ })
  await expect(cards).toHaveCount(2)
  const sheet = saved.getByRole('region', { name: 'Selected whole practice' })
  for (const [lineupNames, lineupDoses] of [[original, originalDoses], [edited, editedDoses]]) {
    const card = cards.filter({ hasText: lineupNames[target] })
    await expect(card).toHaveCount(1)
    await card.click()
    await expect(sheet.locator('.pb-drill-name strong')).toHaveText(lineupNames)
    await expect(sheet.locator('.pb-drill-name small')).toHaveText(lineupDoses)
  }
  await noHorizontalOverflow(page)
  await button(sheet, 'Start this practice').click()
  await expect(page.getByRole('heading', { level: 1, name: edited[0], exact: true })).toBeVisible()
  await button(page, 'Drills 1 of 3').click()
  const activeLineup = page.getByRole('dialog', { name: 'Drills in this practice' })
  await expect(activeLineup.locator('.pb-picker-name strong')).toHaveText(edited)
  await expect(activeLineup.locator('.pb-picker-name small')).toHaveText(editedDoses)
})

test('an exhausted swap pool explains why the lineup must stay as it is', async ({ page }) => {
  const proposal = await openVideoMix(page, swapDrills.slice(0, 3))
  const names = proposal.locator('.pb-drill-name strong')
  await expect(names).toHaveCount(3)
  const original = await names.allTextContents()
  const swap = page.getByRole('button', { name: 'Swap a drill', exact: true })
  await swap.focus()
  await swap.press('Enter')
  const picker = page.getByRole('dialog', { name: 'Swap a drill', exact: true })
  const slot = picker.getByRole('button', { name: 'Swap ' + original[1], exact: true })
  const exhausted = swapDrills.find(drill => drill.title === original[1])
  await expect(slot).toHaveAccessibleDescription(exhausted.dose + ' · No other drill fits')
  await slot.click()
  const empty = page.getByRole('dialog', { name: 'Replace drill 2', exact: true })
  await expect(empty.getByText(original[1] + ' · ' + exhausted.dose, { exact: true })).toBeVisible()
  await expect(empty.getByRole('heading', { name: 'No other drill fits' })).toBeVisible()
  await expect(empty.getByRole('button', { name: /^Use / })).toHaveCount(0)
  await noHorizontalOverflow(page)
  await empty.getByRole('button', { name: 'Back to lineup' }).click()
  await expect(slot).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(picker).toHaveCount(0)
  await expect(swap).toBeFocused()
  await expect(names).toHaveText(original)
  await expect(proposal.getByRole('button', { name: 'Start this practice' })).toBeEnabled()
})
