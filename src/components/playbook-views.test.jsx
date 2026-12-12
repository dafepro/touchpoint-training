import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import TodayView from '../views/TodayView.jsx'
import MyPracticesView, { recentPracticeSessions } from '../views/MyPracticesView.jsx'
import OwnDrillView from '../views/OwnDrillView.jsx'
import RandomPracticeView from '../views/RandomPracticeView.jsx'
import PracticeReview from './PracticeReview.jsx'
import PracticeSequence from './PracticeSequence.jsx'
import { standardDrills } from '../domain/standard-workouts.js'
import { validateAssignment } from '../domain/content.js'

const drill = {
  id: 'close-touches',
  title: 'Close touches',
  instructions: 'Keep the ball close.',
  mode: 'practice',
  sets: 1,
  side: 'both',
  restSec: null,
  media: { id: 'close-touches', status: 'approved', path: '/media/close-touches' }
}
const assignment = { id: 'assigned', revision: 'v1', title: 'First touch', status: 'current', drills: [drill] }
const noop = () => {}

describe('Playbook whole-practice entry', () => {
  it('puts a single start action before numbered drills and keeps independent choices outside the assignment', () => {
    const html = renderToStaticMarkup(
      <TodayView
        assignment={assignment}
        onStart={noop}
        onOpenDrill={noop}
        onWatchDrill={noop}
        onRandom={noop}
        onOwnDrill={noop}
        onBuild={noop}
      />
    )
    expect(html.indexOf('Start practice')).toBeLessThan(html.indexOf('Drills in this practice'))
    expect(html).toContain('One complete practice')
    expect(html).toContain('aria-label="Watch Close touches"')
    expect(html).toContain('Surprise me')
    expect(html).toContain('Create drill')
    expect(html).toContain('Choose my own practice')
    expect(html).not.toContain('Add Close touches')
    expect(html).not.toContain('Search drills')
  })
  it('makes preview non-recording while allowing instruction inspection', () => {
    const html = renderToStaticMarkup(
      <TodayView assignment={assignment} preview onOpenDrill={noop} onWatchDrill={noop} />
    )
    expect(html).toContain('Player preview')
    expect(html).toMatch(/disabled=""[^>]*>.*?Start practice/)
    expect(html).toContain('aria-label="Instructions for Close touches"')
  })
  it('shows only an actual parent note and preserves it in the player preview', () => {
    const html = renderToStaticMarkup(
      <TodayView assignment={{ ...assignment, note: 'Small touches, left foot first.' }} preview />
    )
    expect(html).toContain('Practice note')
    expect(html).not.toContain('Small touches, left foot first.')
    expect(html.indexOf('Start practice')).toBeLessThan(html.indexOf('Practice note'))
    expect(renderToStaticMarkup(<TodayView assignment={assignment} />)).not.toContain('pb-practice-note')
  })
  it('reuses exact immutable assignment snapshots and deduplicates repeated editions', () => {
    const older = { ...assignment, revision: 'v0' }
    const history = [{ assignment: older }, { assignment }, { assignment }]
    const snapshot = structuredClone(history)
    const result = recentPracticeSessions(history).map(session => session.assignment)
    expect(result).toEqual([assignment, older])
    expect(result[0]).toBe(assignment)
    expect(validateAssignment(result[0])).toEqual(assignment)
    expect(history).toEqual(snapshot)
  })
  it('shows the latest matching drill once in Recent while preserving each prescription and whole practice', () => {
    const record = (id, origin, overrides = {}) => ({
      origin,
      assignment: { ...assignment, id, drills: [{ ...drill, id: 'occurrence-' + id, mode: 'reps', reps: 5, ...overrides }] }
    })
    const history = [record('old', 'single-drill'), record('twice', 'single-drill', { sets: 2 }),
      record('whole', 'personal'), record('new', 'single-drill')]
    expect(recentPracticeSessions(history).map(session => session.assignment.id)).toEqual(['new', 'whole', 'twice'])
    expect(history).toHaveLength(4)
  })
  it('pins the active attempt ahead of a more recently saved one and shows both checkpoints in Recent', () => {
    const practice = { ...assignment, drills: [{ ...drill, mode: 'reps', reps: 15, sets: 2 }] }
    const session = (id, status, actual, endedAt) => ({
      id, status, assignment: practice, startedAt: 1, endedAt, currentRowId: 'current', phase: 'working',
      rows: [{ id: 'current', drillId: drill.id, setNumber: 2, mode: 'reps', target: 15, actual, status: 'stopped' }]
    })
    const parked = { ...session('recently-parked', 'partial', 5, 80), startedAt: 50 }
    const active = session('continuing', 'active', 8, null)
    const completed = session('finished', 'completed', 15, 95)
    const history = [parked, { ...active, status: 'partial' }, completed]
    expect(recentPracticeSessions(history, active).map(record => record.id)).toEqual([active.id, parked.id])
    const html = renderToStaticMarkup(
      <MyPracticesView history={history} activeSession={active} value={{ tab: 'recent', query: '', selected: null }}
        onContinueSession={noop} onStartOverSession={noop} />
    )
    expect(html).toContain('Close touches · Set 2 of 2 · 8 of 15 reps')
    expect(html).toContain('Close touches · Set 2 of 2 · 5 of 15 reps')
    expect(html.match(/>Continue practice</g)).toHaveLength(2)
    expect(html.match(/>Start over</g)).toHaveLength(2)
    expect(html).not.toContain('Start this practice')
  })
  it('reopens standalone drills and one-drill practices according to how they were started', () => {
    const renderRecent = origin => renderToStaticMarkup(
      <MyPracticesView history={[{ assignment, origin }]} onStart={noop} onStartDrill={noop}
        value={{ tab: 'recent', query: '', selected: origin === 'single-drill' ? 'drill/assigned:v1' : 'assigned:v1' }} />
    )
    const single = renderRecent('single-drill')
    expect(single).toContain('Do drill again')
    expect(single).toContain('Selected drill')
    expect(single).toContain('Build a practice with this drill')
    expect(single).not.toContain('Start this practice')
    for (const origin of ['featured', 'personal', undefined]) {
      const practice = renderRecent(origin)
      expect(practice).toContain('Start this practice')
      expect(practice).not.toContain('Do drill again')
    }
  })
  it('starts saved sessions as a whole before exposing drill inspection', () => {
    const html = renderToStaticMarkup(
      <MyPracticesView
        value={{ tab: 'saved', selected: 'assigned:v1', query: '' }}
        saved={[assignment]}
        onStart={noop}
        onAdapt={noop}
        onNew={noop}
        onOwnDrill={noop}
      />
    )
    expect(html.indexOf('Start this practice')).toBeLessThan(html.indexOf('Drills in this practice'))
    expect(html).toContain('Make it fit today')
    expect(html).not.toContain('Add Close touches')
  })
  it('identifies same-title suggested and imported mixes by their saved drill order while collapsed', () => {
    const mix = {
      ...assignment, id: 'mix-original', title: 'Ball control mix',
      drills: [drill, { ...drill, id: 'sole', title: 'Sole rolls' }, { ...drill, id: 'wall', title: 'Wall passes' }]
    }
    const variation = { ...mix, id: 'shared-import', drills: [mix.drills[0], mix.drills[2], mix.drills[1]] }
    const html = renderToStaticMarkup(<MyPracticesView saved={[mix, variation]} />)
    expect(html).toContain('Close touches · Sole rolls · Wall passes')
    expect(html).toContain('Close touches · Wall passes · Sole rolls')
    expect(html).not.toContain('Selected whole practice')
  })
  it('keeps only same-origin approved media in miniature previews', () => {
    const html = renderToStaticMarkup(
      <PracticeSequence
        drills={[{ ...drill, media: { ...drill.media, path: 'https://youtube.com/watch?v=bad' } }]}
        onOpenDrill={noop}
      />
    )
    expect(html).not.toContain('<video')
    expect(html).not.toContain('youtube.com')
  })
})

describe('Independent training choices', () => {
  it('defaults a personal drill to time spent without guessed repetitions', () => {
    const html = renderToStaticMarkup(<OwnDrillView onSubmit={noop} />)
    expect(html).toContain('aria-pressed="true">Time spent')
    expect(html).toContain('Your timer counts up')
    expect(html).toContain('Start my drill')
    expect(html).toContain('Save for later')
    expect(html).not.toContain('type="number"')
    expect(html).not.toContain('type="file"')
  })
  it('keeps personal drill maintenance secondary and deletion inside edit mode', () => {
    const saved = { ...drill, id: 'custom-test', media: { id: 'custom-test', status: 'unavailable' } }
    const normal = renderToStaticMarkup(<OwnDrillView savedDrills={[saved]} onSubmit={noop} onEditSaved={noop} />)
    expect(normal).toContain('aria-label="Edit Close touches"')
    expect(normal).not.toContain('Delete drill')
    expect(normal).toContain('noValidate=""')
    const editing = renderToStaticMarkup(
      <OwnDrillView editingId="custom-test" savedDrills={[saved]} onSubmit={noop} onCancelEdit={noop} onDelete={noop} />
    )
    expect(editing).toContain('Save changes')
    expect(editing).toContain('Cancel edit')
    expect(editing).toContain('Delete drill')
    expect(editing).not.toContain('Start my drill')
  })
  it('shows the quick skills and the suggested practice requirements before Start', () => {
    const html = renderToStaticMarkup(
      <RandomPracticeView library={standardDrills()} initialSeed="view-test" onStart={noop} />
    )
    expect(html).toContain('Outdoors')
    expect(html).toContain('6 × 6 m')
    expect(html).toContain('Practice requirements')
    for (const label of ['Shooting', 'Dribbling', 'Passing', 'Pick for me']) expect(html).toContain(label)
    expect(html).toContain('ball')
    expect(html).toContain('Random practice proposal')
    expect(html).toContain('cones')
    expect(html).toContain('Include drills with unlisted space needs')
    expect(html).toContain('Start this practice')
    expect(html).toContain('Shuffle again')
  })
  it('offers no startable random proposal when no drill fits', () => {
    const html = renderToStaticMarkup(<RandomPracticeView library={[]} initialSeed="empty" onStart={noop} />)
    expect(html).toContain('Try another setup')
    expect(html).not.toContain('aria-label="Random practice proposal"')
    expect(html).not.toContain('Start this practice')
  })
  it('offers the actual catalog footprint in the setup selector for larger spaces', () => {
    const [drill] = standardDrills()
    drill.metadata.requirements.space = { lengthM: 15, widthM: 25 }
    drill.metadata.requirements.equipment = ['markers']
    const html = renderToStaticMarkup(<RandomPracticeView library={[drill]} initialSeed="field" onStart={noop} />)
    expect(html).toContain('value="25x15"')
    expect(html).toContain('25 × 15 m')
    expect(html).toContain('<span>markers</span>')
  })
  it('makes the organizer an explicit named session, not a second catalog', () => {
    const html = renderToStaticMarkup(
      <PracticeReview
        draft={{ title: assignment.title, drills: assignment.drills }}
        onChange={noop}
        onAdd={noop}
        onNew={noop}
        onSwap={noop}
        onPreview={noop}
      />
    )
    expect(html).toContain('Practice name')
    expect(html).toContain('Add drill')
    expect(html).toContain('aria-label="Edit Close touches"')
    expect(html).not.toContain('Search drills')
  })
})
