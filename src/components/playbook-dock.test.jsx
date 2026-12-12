import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import PracticeActionDock from './PracticeActionDock.jsx'

const action = () => {}
const base = { drill: { id: 'touch', mode: 'time', sets: 2, durationSec: 30 }, phase: 'working', sets: [{ id: 'one', setNumber: 1 }, { id: 'two', setNumber: 2 }], currentSetIndex: 0, drillIndex: 0, drillCount: 2, onPrimary: action, onStop: action, onQuit: action }
const render = fields => renderToStaticMarkup(<PracticeActionDock {...base} {...fields}/>)
const labelAttribute = label => `aria-label="${label.replace('&', '&amp;')}"`

describe('work-dock state actions', () => {
  it.each([
    [{ remainingSeconds: 9.75, recordDestination: 'rest' }, 'Log 20 sec & rest'],
    [{ currentSetIndex: 1, recordDestination: 'next-drill' }, 'Log 30 sec & continue'],
    [{ currentSetIndex: 1, drillIndex: 1 }, 'Log 30 sec & finish'],
    [{ currentSetIndex: 0, recordDestination: 'cooldown' }, 'Log 30 sec & cool down'],
    [{ phase: 'rest' }, 'End rest'],
    [{ phase: 'review', actualValue: 10, onActualChange: action }, 'Log 10 sec & continue'],
    [{ phase: 'complete' }, 'Finish practice'],
  ])('names the next action for the current phase and position: %j', (fields, label) => {
    expect(render(fields)).toContain(labelAttribute(label))
  })
  it('shows one recording action when the countdown was fully observed', () => {
    const html = render({ phase: 'review', observedExpiry: true, actualValue: 9, recordDestination: 'rest' })
    expect(html).toContain(labelAttribute('Log 30 sec & rest'))
    expect(html).toContain('Timer finished')
    expect(html).not.toMatch(/type="number"|Keep unfinished|aria-label="Pause set"/)
  })
  it.each(['', -1, 2.5, 10001])('prevents recording an invalid repetition count: %j', actualValue => {
    const html = render({ drill: { ...base.drill, mode: 'reps', reps: 15 }, actualValue, onActualChange: action })
    expect(html).toContain('disabled="" aria-label="Log reps"')
    expect(html).toContain('aria-invalid="true"')
    expect(html).toContain('disabled="" aria-label="Add one repetition"')
  })
  it('requires whole seconds when confirming an interrupted timer', () => {
    const html = render({ phase: 'review', actualValue: 3.5, onActualChange: action })
    expect(html).toContain('disabled="" aria-label="Log seconds"')
    expect(html).toContain('aria-invalid="true"')
  })
  it('keeps rest controls and a right-side pause button available without live timers being focusable', () => {
    const html = render({ phase: 'rest', remainingSeconds: 17, onPauseRest: action, onResumeRest: action, onAdjustRest: action })
    expect(html).toContain('0:17')
    expect(html).toContain('aria-label="Pause rest"')
    expect(html).toContain('aria-label="Reduce rest by 15 seconds"')
    expect(html).toContain('aria-label="Add 15 seconds of rest"')
    expect(html.indexOf('qt-control-readout')).toBeLessThan(html.indexOf('qt-control-play'))
    expect(html).not.toMatch(/role="timer"[^>]*tabindex/)
  })
  it('counts left and right foot rows as separate work before offering the next drill', () => {
    const fields = { drill: { ...base.drill, side: 'each' }, sets: [{ setNumber: 1, side: 'left' }, { setNumber: 1, side: 'right' }, { setNumber: 2, side: 'left' }, { setNumber: 2, side: 'right' }] }
    expect(render({ ...fields, currentSetIndex: 2, drillIndex: 1 })).toContain(labelAttribute('Log 30 sec & continue'))
    expect(render({ ...fields, currentSetIndex: 3, drillIndex: 1 })).toContain(labelAttribute('Log 30 sec & finish'))
    expect(render({ ...fields, currentSetIndex: 3 })).toContain('Right foot')
  })
  it('retains disabled state for a read-only session in every action', () => {
    const html = render({ disabled: true, onPrimary: undefined, onStop: undefined, onQuit: undefined })
    expect(html).toContain('disabled="" ' + labelAttribute('Log 30 sec & continue'))
    expect(html).toMatch(/disabled="" aria-label="Quit practice"/)
  })
})
