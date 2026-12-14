import { describe, expect, it } from 'vitest'
import { syntheticCatalog } from '../../fixtures/catalog.js'
import { resumeSavedSession } from './session.js'
import {
  createSession,
  createStartedSession,
  getSessionView,
  reduceSession,
  selectCurrentAssignment,
  validateCatalog,
  validateSession
} from './index.js'
const copy = (value) => structuredClone(value)
const assignment = () => selectCurrentAssignment(syntheticCatalog)
const one = (mode = 'time', extra = {}) => {
  const a = assignment()
  a.drills = [{ ...a.drills.find((drill) => drill.mode === mode), ...extra }]
  return a
}
let sequence = 0
function command(session, type, now, fields = {}) {
  return reduceSession(session, {
    type,
    now,
    id: `command-${++sequence}`,
    sessionId: session.id,
    rowId: session.currentRowId,
    ...fields
  })
}
const start = (a) => createSession(a, { id: 'test-session', now: 0 })
describe('validated content and immutable assignment snapshots', () => {
  it('validates a standalone origin without reclassifying existing practice snapshots', () => {
    const single = start(one())
    expect(validateSession(single).origin).toBeUndefined()
    expect(validateSession({ ...single, origin: 'personal' }).origin).toBe('personal')
    expect(validateSession({ ...single, origin: 'single-drill' }).origin).toBe('single-drill')
    expect(() => validateSession({ ...start(assignment()), origin: 'single-drill' })).toThrow('exactly one drill')
  })
  it('selects a deliberate current edition and preserves archived content', () => {
    expect(validateCatalog(syntheticCatalog).assignments).toHaveLength(2)
    expect(assignment().id).toBe('synthetic-current')
    const catalog = copy(syntheticCatalog)
    const priorEdition = { ...copy(catalog.assignments[0]), status: 'archived', revision: 'old-revision' }
    catalog.assignments.push(priorEdition)
    expect(selectCurrentAssignment(catalog).revision).toBe('synthetic-assignment-v1')
    delete catalog.currentAssignmentRevision
    expect(() => validateCatalog(catalog)).toThrow('exact assignment edition')
  })
  it.each([
    [
      'external URL',
      (d) => {
        d.media.path = 'https://youtube.com/watch?v=test'
      }
    ],
    [
      'path traversal',
      (d) => {
        d.media.path = '/media/../private'
      }
    ],
    [
      'negative reps',
      (d) => {
        d.reps = -1
      }
    ],
    [
      'missing rest',
      (d) => {
        delete d.restSec
      }
    ],
    [
      'ambiguous mode',
      (d) => {
        d.mode = 'distance'
      }
    ],
    [
      'unapproved poster',
      (d) => {
        d.media.poster = 'https://outside.example/private'
      }
    ],
    [
      'private provenance',
      (d) => {
        d.permissionRecord = 'operator-only'
      }
    ],
    [
      'asset identity mismatch',
      (d) => {
        d.media.path = '/media/some-other-id'
      }
    ]
  ])('refuses %s without guessing a prescription', (_, mutate) => {
    const catalog = copy(syntheticCatalog)
    mutate(catalog.assignments[0].drills[0])
    expect(() => validateCatalog(catalog)).toThrow()
  })
  it('does not mutate active or completed prescriptions when a catalog changes', () => {
    const a = assignment()
    const session = start(a)
    a.drills[0].reps = 999
    a.title = 'Changed'
    a.status = 'archived'
    expect(session.assignment.drills[0].reps).toBe(4)
    expect(session.assignment.title).toContain('Synthetic')
    expect(validateSession(session)).toEqual(session)
  })
})
describe('one session controller', () => {
  it('starts the other foot of the same set directly from rest without recording any work on that foot', () => {
    let session = command(start(one('reps', { sets: 1, side: 'each', restSec: 20 })), 'START', 0)
    session = command(session, 'DONE', 1000, { actual: 3 })
    expect(getSessionView(session, 1000)).toMatchObject({
      phase: 'rest', currentRow: { side: 'right', setNumber: 1 },
      primaryAction: { label: 'Start set 1' }
    })
    session = command(session, 'START_AFTER_REST', 1100)
    expect(session.timer).toBeNull()
    expect(session.phase).toBe('working')
    expect(session.rows[0].actual).toBe(3)
    expect(session.rows[1].actual).toBeNull()
    expect(validateSession(session)).toEqual(session)
  })

  it('checkpoints a timed set when switching drills and keeps the recorded rest', () => {
    const a = assignment()
    const timed = { ...a.drills.find((drill) => drill.mode === 'time'), sets: 1 }
    const reps = { ...a.drills.find((drill) => drill.mode === 'reps'), sets: 1, restSec: 10 }
    const extra = { ...timed, id: 'extra-timed' }
    a.drills = [timed, reps, extra]
    let s = command(start(a), 'START', 0)
    s = command(s, 'SELECT_DRILL', 2000, { drillId: reps.id })
    expect(s.rows[0]).toMatchObject({ status: 'stopped', actual: 2 })
    expect(s.timer).toBeNull()
    expect(validateSession(s)).toEqual(s)
    s = command(s, 'START', 3000)
    s = command(s, 'DONE', 4000, { actual: reps.reps })
    expect(getSessionView(s, 4000)).toMatchObject({ drill: { id: extra.id }, phase: 'rest' })
    expect(command(s, 'SELECT_DRILL', 4000, { drillId: reps.id })).toBe(s)
    const rest = s.timer
    s = command(s, 'SELECT_DRILL', 4500, { drillId: timed.id })
    expect(s.timer).toEqual(rest)
    expect(getSessionView(s, 4500)).toMatchObject({
      nextDrill: { id: timed.id }, phase: 'rest',
      primaryAction: { type: 'START_AFTER_REST', label: 'Resume set 1' }
    })
    expect(command(s, 'START_AFTER_REST', 5100, { rowId: rest.ownerRowId })).toBe(s)
    s = command(s, 'START_AFTER_REST', 6000)
    expect(command(s, 'START_AFTER_REST', 6001)).toBe(s)
    expect(s.timer.elapsedBefore).toBe(2)
    expect(validateSession(s)).toEqual(s)
  })

  it('records independent sides and preserves zero actual reps as unmet', () => {
    let s = start(one('reps', { sets: 1, side: 'each', restSec: 0 }))
    expect(s.rows.map((row) => row.side)).toEqual(['left', 'right'])
    s = command(s, 'START', 0)
    s = command(s, 'DONE', 1000, { actual: 0 })
    expect(s.rows[0]).toMatchObject({ status: 'done', actual: 0, prescriptionMet: false })
    expect(s.phase).toBe('ready')
    expect(s.currentRowId).toContain('right')
    s = command(s, 'START', 2000)
    s = command(s, 'DONE', 3000)
    expect(getSessionView(s, 3000)).toMatchObject({ allWorkRecorded: true, prescriptionMet: false })
    s = command(s, 'FINISH', 4000)
    expect(s.status).toBe('partial')
    expect(validateSession(s)).toEqual(s)
  })
  it('accepts an explicit fast completion while ignoring duplicate and stale actions', () => {
    const initial = start(one('reps'))
    let s = command(initial, 'START', 0)
    const done = { type: 'DONE', now: 200, actual: 1, id: 'same-command', sessionId: s.id, rowId: s.currentRowId }
    s = reduceSession(s, done)
    expect(reduceSession(s, done)).toBe(s)
    expect(command(s, 'START', 2000, { rowId: initial.currentRowId })).toBe(s)
    expect(command(s, 'START', 2000, { sessionId: 'other-session' })).toBe(s)
    expect(reduceSession(initial, { type: 'START', now: 0, id: 'missing-row', sessionId: initial.id })).toBe(initial)
  })
  it('offers one loggable target on foreground expiry, including after reload or saving for later', () => {
    let s = start(one('time', { sets: 2 }))
    s = command(s, 'START', 0)
    for (let now = 1000; now <= 5000; now += 1000) s = command(s, 'TICK', now)
    expect(s.phase).toBe('review')
    expect(s.rows[0].status).toBe('pending')
    expect(s.timer.reviewElapsed).toBe(5)
    expect(getSessionView(s, 5300)).toMatchObject({ observedExpiry: true, elapsedSec: 5, recordDestination: 'rest' })
    const back = command(s, 'BACKGROUND', 5500)
    expect(getSessionView(command(validateSession(back), 'RECONCILE', 60000), 60000).observedExpiry).toBe(true)
    const saved = validateSession(command(s, 'FINISH', 60000, { saveForLater: true }))
    const reopened = validateSession(resumeSavedSession(saved, 70000))
    expect(getSessionView(reopened, 70000)).toMatchObject({ observedExpiry: true, elapsedSec: 5, recordDestination: 'rest' })
    s = command(s, 'CONFIRM_REVIEW', 5500, { actual: 5 })
    expect(s.rows[0]).toMatchObject({ status: 'done', actual: 5, prescriptionMet: true })
    expect(s.phase).toBe('rest')
    const next = command(s, 'TICK', 6000)
    expect(next.rows.filter((row) => row.status === 'done')).toHaveLength(1)
    expect(validateSession(next)).toEqual(next)
  })
  it.each(['RECONCILE', 'TICK'])('unobserved expiry via %s enters review without credit or rest', (type) => {
    let s = start(one('time', { sets: 2 }))
    s = command(s, 'START', 0)
    s = command(s, 'BACKGROUND', 1000)
    s = command(s, type, 10000)
    expect(s.phase).toBe('review')
    expect(s.rows[0].status).toBe('pending')
    expect(getSessionView(s, 10000)).toMatchObject({ observedExpiry: false, elapsedSec: 1 })
    expect(s.timer.kind).toBe('work')
    s = command(s, 'CONFIRM_REVIEW', 11000, { actual: 3 })
    expect(s.rows[0]).toMatchObject({ actual: 3, status: 'done', prescriptionMet: false })
    expect(s.phase).toBe('rest')
    expect(validateSession(s)).toEqual(s)
  })
  it('a long foreground callback gap requires review even without visibility notification', () => {
    let s = command(start(one('time')), 'START', 0)
    s = command(s, 'TICK', 6000)
    expect(s.phase).toBe('review')
    expect(getSessionView(s, 6000)).toMatchObject({ observedExpiry: false, elapsedSec: 0 })
    expect(s.rows[0].actual).toBeNull()
  })
  it('returning before expiry can resume observation, and rest expiry only becomes ready', () => {
    let s = command(start(one('time', { sets: 2 })), 'START', 0)
    s = command(s, 'BACKGROUND', 1000)
    s = command(s, 'RECONCILE', 3000)
    s = command(s, 'TICK', 4000)
    s = command(s, 'TICK', 5000)
    expect(s.phase).toBe('review')
    expect(getSessionView(s, 5000)).toMatchObject({ observedExpiry: false, elapsedSec: 1 })
    s = command(s, 'CONFIRM_REVIEW', 5500, { actual: 5 })
    expect(s.phase).toBe('rest')
    s = command(s, 'RECONCILE', 30000)
    expect(s.phase).toBe('ready')
    expect(s.timer).toBeNull()
    expect(s.rows.filter((row) => row.status === 'done')).toHaveLength(1)
  })
  it('keeps legacy and interrupted reviews editable, including a pause after returning to the foreground', () => {
    let s = command(start(one('time', { durationSec: 20 })), 'START', 0)
    s = command(s, 'BACKGROUND', 1000)
    s = command(s, 'RECONCILE', 3000)
    s = command(s, 'TICK', 4000)
    s = command(s, 'STOP', 4800)
    expect(getSessionView(s, 4800)).toMatchObject({ phase: 'review', observedExpiry: false, elapsedSec: 1 })
    s.timer.reviewElapsed = 600 // Old records stored wall time as the proposed result.
    expect(getSessionView(validateSession(s), 600000)).toMatchObject({ observedExpiry: false, elapsedSec: 1 })
    const saved = command(s, 'FINISH', 600000, { saveForLater: true })
    saved.continuation.elapsedSec = 600
    expect(getSessionView(resumeSavedSession(validateSession(saved), 700000), 700000))
      .toMatchObject({ observedExpiry: false, elapsedSec: 1 })
  })
  it('describes what follows the selected set in actual execution order', () => {
    const a = one('reps', { sets: 2, side: 'both', restSec: 0 })
    a.note = 'Cool down for 1 minute.'
    const later = { ...a.drills[0], id: 'later-drill', sets: 1 }
    a.drills.push(later)
    let s = start(a)
    const firstId = s.currentRowId
    const destination = () => getSessionView(s, 0).recordDestination
    expect(destination()).toBe('next-set')
    s = command(s, 'SELECT_DRILL', 0, { drillId: later.id })
    expect(destination()).toBe('next-drill')
    s = command(command(s, 'START', 0), 'DONE', 1000)
    expect(s.currentRowId).toBe(firstId)
    s = command(command(s, 'START', 2000), 'DONE', 3000)
    expect(destination()).toBe('cooldown')
    s = command(command(s, 'START', 4000), 'DONE', 5000)
    expect(s.phase).toBe('cooldown')
    expect(getSessionView(start(one('reps', { sets: 1, side: 'both', restSec: 60 })), 0).recordDestination).toBe('finish')
  })
  it('records the same whole seconds shown on a paused early finish, while resume keeps fractional progress', () => {
    const work = command(start(one('time', { sets: 2 })), 'START', 0)
    const paused = command(work, 'STOP', 1700)
    expect(paused.rows[0].actual).toBe(1.7)
    expect(command(paused, 'START', 8000).timer.elapsedBefore).toBe(1.7)
    expect(command(paused, 'DONE', 8000).rows[0].actual).toBe(1)
    expect(command(work, 'DONE', 1700).rows[0].actual).toBe(1)
  })
  it('early Done records actual elapsed and Stop retains partial without rest', () => {
    let s = command(start(one('time', { sets: 2 })), 'START', 0)
    s = command(s, 'DONE', 1000)
    expect(s.rows[0]).toMatchObject({ actual: 1, prescriptionMet: false })
    s = command(s, 'SKIP_REST', 2000)
    s = command(s, 'START', 3000)
    s = command(s, 'STOP', 5000)
    expect(s.phase).toBe('ready')
    expect(s.timer).toBeNull()
    expect(s.rows[1]).toMatchObject({ actual: 2, status: 'stopped', prescriptionMet: false })
    s = command(s, 'START', 6000)
    expect(getSessionView(s, 6000).remainingSec).toBe(3)
  })
  it('pause/adjust/resume rest and undo affect only their recorded row', () => {
    let s = command(start(one('reps')), 'START', 0)
    s = command(s, 'DONE', 1000)
    s = command(s, 'PAUSE_REST', 4000)
    expect(getSessionView(s, 100000).remainingSec).toBe(7)
    s = command(s, 'ADJUST_REST', 100000, { deltaSec: 3 })
    s = command(s, 'RESUME_REST', 101000)
    expect(getSessionView(s, 101000).remainingSec).toBe(10)
    s = command(s, 'UNDO', 102000)
    expect(s.rows[0].status).toBe('pending')
    expect(s.phase).toBe('ready')
    expect(s.timer).toBeNull()
  })
  it('starting the next row ends the previous row undo window even after Stop', () => {
    let s = command(start(one('reps', { sets: 2, restSec: 0 })), 'START', 0)
    s = command(s, 'DONE', 1000)
    expect(getSessionView(s, 1000).canUndo).toBe(true)
    s = command(s, 'START', 2000)
    s = command(s, 'STOP', 3000)
    expect(getSessionView(s, 3000).canUndo).toBe(false)
    expect(command(s, 'UNDO', 4000)).toBe(s)
  })
  it('watch review contains no athletic quantity and never starts work', () => {
    let s = start(one('watch'))
    expect(command(s, 'START', 0)).toBe(s)
    s = command(s, 'ACKNOWLEDGE', 1000)
    expect(s.rows[0]).toMatchObject({ actual: null, status: 'done', prescriptionMet: true })
    s = command(s, 'FINISH', 2000)
    expect(s.status).toBe('completed')
    expect(command(s, 'UNDO', 3000)).toBe(s)
  })
  it('finishing active work saves observed partial effort without credit or rest', () => {
    let s = command(start(one('time')), 'START', 0)
    s = command(s, 'FINISH', 1500)
    expect(s.rows[0]).toMatchObject({ actual: 1.5, status: 'stopped', prescriptionMet: false })
    expect(s.status).toBe('partial')
    expect(s.timer).toBeNull()
    expect(validateSession(s)).toEqual(s)
  })
  it('Stop or Finish from interrupted review excludes unobserved wall time', () => {
    let interrupted = command(start(one('time')), 'START', 0)
    interrupted = command(interrupted, 'BACKGROUND', 1000)
    interrupted = command(interrupted, 'RECONCILE', 30000)
    const stopped = command(interrupted, 'STOP', 31000)
    expect(stopped.rows[0]).toMatchObject({ actual: 1, status: 'stopped', prescriptionMet: false })
    const finished = command(interrupted, 'FINISH', 31000)
    expect(finished.rows[0].actual).toBe(1)
    expect(finished.status).toBe('partial')
    let resumed = command(stopped, 'START', 32000)
    expect(getSessionView(resumed, 32000).remainingSec).toBe(4)
    expect(resumed.rows[0].status).toBe('stopped')
  })
  it.each(['TICK', 'STOP'])('keeps an observed expiry when a working-phase pause races the last %s', (first) => {
    let s = command(start(one('time', { durationSec: 1 })), 'START', 0)
    s = command(s, first, 1050, { expectedPhase: 'working' })
    expect(getSessionView(s, 1060)).toMatchObject({ observedExpiry: true, elapsedSec: 1, phase: 'review' })
    expect(command(s, 'STOP', 1100, { expectedPhase: 'working' })).toBe(s)
    expect(s.rows[0].status).toBe('pending')
    expect(command(s, 'STOP', 1200, { expectedPhase: 'review' }).rows[0]).toMatchObject({ actual: 1, status: 'stopped' })
  })
  it('resuming saved time at or above target requires confirmation rather than implicit credit', () => {
    let s = command(start(one('time', { durationSec: 1 })), 'START', 0)
    s = command(s, 'FINISH', 1500)
    expect(s.rows[0].actual).toBe(1.5)
    s = resumeSavedSession(validateSession(s), 2000)
    s = command(s, 'TICK', 2200)
    expect(s.phase).toBe('review')
    expect(s.rows[0].prescriptionMet).toBe(false)
    expect(s.rows[0].status).toBe('stopped')
    s = command(s, 'CONFIRM_REVIEW', 3000, { actual: 1.5 })
    expect(s.rows[0].prescriptionMet).toBe(true)
  })
  it('finishes incomplete work honestly and keeps a completed snapshot immutable', () => {
    let s = start(assignment())
    const initial = copy(s)
    s = command(s, 'FINISH', 1000)
    expect(s.status).toBe('partial')
    expect(s.assignment).toEqual(initial.assignment)
    expect(command(s, 'START', 2000)).toBe(s)
  })
  it('completes the whole synthetic flow, with no private content', () => {
    let s = start(assignment())
    let now = 0
    while (s.phase !== 'complete') {
      if (s.phase === 'rest') s = command(s, 'SKIP_REST', (now += 1000))
      else if (s.phase === 'review') s = command(s, 'CONFIRM_REVIEW', (now += 1000), { actual: 5 })
      else if (getSessionView(s, now).currentRow.mode === 'watch') s = command(s, 'ACKNOWLEDGE', (now += 1000))
      else {
        s = command(s, 'START', (now += 1000))
        const duration = getSessionView(s, now).currentRow.mode === 'time' ? 5 : 1
        for (let i = 0; i < duration; i++) s = command(s, 'TICK', (now += 1000))
        if (s.phase === 'working') s = command(s, 'DONE', now)
      }
      validateSession(s)
    }
    s = command(s, 'FINISH', (now += 1000))
    expect(s.status).toBe('completed')
    expect(s.rows).toHaveLength(6)
    expect(s.rows.filter((row) => row.mode === 'watch')[0].actual).toBeNull()
  })
})

describe('self-paced physical practice', () => {
  const practice = () => one('watch', { mode: 'practice', sets: 1, side: 'both', restSec: null })
  it('requires starting and explicitly completing a drill without inventing quantity', () => {
    let s = start(practice())
    expect(getSessionView(s, 0).primaryAction).toEqual({ type: 'START', label: 'Start drill' })
    expect(command(s, 'ACKNOWLEDGE', 0)).toBe(s)
    expect(command(s, 'DONE', 0)).toBe(s)
    s = command(s, 'START', 0)
    expect(s.timer).toBeNull()
    expect(getSessionView(s, 0).primaryAction.label).toBe('Drill done')
    expect(command(s, 'DONE', 200).rows[0].practiceSeconds).toBe(0.2)
    s = validateSession(JSON.parse(JSON.stringify(s)))
    expect(command(s, 'TICK', 100000)).toEqual(s)
    expect(() => command(s, 'DONE', 100001, { actual: 20 })).toThrow('no measured quantity')
    s = command(s, 'DONE', 100002)
    expect(s.rows[0]).toMatchObject({ target: null, actual: null, status: 'done', prescriptionMet: true })
    s = command(s, 'FINISH', 100003)
    expect(s.status).toBe('completed')
    expect(validateSession(s)).toEqual(s)
  })
  it('preserves unfinished practice and supports undo and resume', () => {
    let s = command(start(practice()), 'START', 0)
    const partial = command(s, 'FINISH', 1000)
    expect(partial.status).toBe('partial')
    expect(partial.rows[0].actual).toBeNull()
    expect(validateSession(partial)).toEqual(partial)
    s = command(s, 'STOP', 1000)
    expect(s.rows[0].status).toBe('stopped')
    s = command(s, 'START', 2000)
    s = command(s, 'DONE', 3000)
    s = command(s, 'UNDO', 4000)
    expect(s.rows[0]).toMatchObject({ status: 'stopped', actual: null, prescriptionMet: false })
    expect(validateSession(s)).toEqual(s)
  })
  it('refuses quantities and sides in a self-paced drill', () => {
    for (const extra of [{ reps: 10 }, { durationSec: 60 }, { sets: 2 }, { side: 'each' }, { restSec: 20 }]) {
      const a = practice()
      Object.assign(a.drills[0], extra)
      expect(() => start(a)).toThrow('Self-paced')
    }
    const s = command(command(start(practice()), 'START', 0), 'DONE', 1000)
    s.rows[0].actual = 10
    expect(() => validateSession(s)).toThrow('Self-paced')
  })
})

describe('self-paced elapsed practice time', () => {
  const practice = () => one('watch', { mode: 'practice', sets: 1, side: 'both', restSec: null })
  it('counts elapsed seconds, pauses, survives reload and records duration separately from targets', () => {
    let s = command(start(practice()), 'START', 1000)
    expect(getSessionView(s, 61000).practiceSeconds).toBe(60)
    s = command(s, 'PAUSE_PRACTICE', 61000)
    expect(getSessionView(s, 121000).practiceSeconds).toBe(60)
    s = validateSession(JSON.parse(JSON.stringify(s)))
    s = command(s, 'RECONCILE', 122000)
    expect(getSessionView(s, 123000).practicePaused).toBe(true)
    s = command(s, 'RESUME_PRACTICE', 123000)
    s = command(s, 'DONE', 133000)
    expect(s.rows[0]).toMatchObject({ practiceSeconds: 70, target: null, actual: null, status: 'done' })
    expect(s.practiceTimer).toBeNull()
    expect(validateSession(s)).toEqual(s)
    s = command(s, 'UNDO', 134000)
    expect(s.rows[0].practiceSeconds).toBeUndefined()
    expect(validateSession(s)).toEqual(s)
  })
  it('continues a running stopwatch across reload, checkpoints partial work and resumes it', () => {
    let s = command(start(practice()), 'START', 0)
    s = command(validateSession(JSON.parse(JSON.stringify(s))), 'RECONCILE', 20000)
    expect(getSessionView(s, 21000).practiceSeconds).toBe(21)
    s = command(s, 'STOP', 21000)
    expect(s.rows[0].practiceSeconds).toBe(21)
    s = command(s, 'START', 25000)
    s = command(s, 'FINISH', 30000)
    expect(s.rows[0]).toMatchObject({ practiceSeconds: 26, status: 'stopped' })
    expect(s.status).toBe('partial')
    expect(validateSession(s)).toEqual(s)
  })
  it('does not fabricate past duration when resuming a legacy active drill', () => {
    let s = command(start(practice()), 'START', 0)
    delete s.practiceTimer
    s = command(validateSession(s), 'RECONCILE', 60000)
    expect(getSessionView(s, 61000).practiceSeconds).toBe(1)
  })
  it('rejects corrupt duration and stopwatch ownership', () => {
    const s = command(start(practice()), 'START', 0)
    s.practiceTimer.ownerRowId = 'missing-row'
    expect(() => validateSession(s)).toThrow('stopwatch')
    const done = command(command(start(practice()), 'START', 0), 'DONE', 1000)
    done.rows[0].practiceSeconds = -1
    expect(() => validateSession(done)).toThrow()
  })
  it('preserves elapsed practice when the wall clock jumps', () => {
    let s = command(start(practice()), 'START', 1000)
    s = command(s, 'CLOCK_CHANGE', 5000, { previousNow: 11000, clockShiftMs: -6000, clockRevision: 0 })
    expect(getSessionView(s, 6000).practiceSeconds).toBe(11)
    expect(validateSession(s)).toEqual(s)
  })
})

describe('player-armed hands-free timed sets', () => {
  const tick = (session, now) => command(session, 'TICK', now, { handsFreeSince: 0 })
  const advance = (session, now, extra = {}) => command(session, 'ADVANCE_HANDS_FREE', now, {
    handsFreeSince: 0, handsFreeObservedAt: now - 500, expectedPhase: session.phase, ...extra
  })
  const interval = (extra = {}) => command(start(one('time', {
    sets: 1, durationSec: 2, side: 'each', restSec: 2, ...extra
  })), 'START', 0)

  it('keeps the timer stopped through instructions for both sides and saves after the last observed set', () => {
    let s = tick(tick(interval(), 1000), 2000)
    expect(s.phase).toBe('rest')
    expect(s.rows.map(row => row.actual)).toEqual([2, null])
    s = tick(tick(s, 3000), 4000)
    expect(s).toMatchObject({ phase: 'ready', timer: null })
    expect(getSessionView(s, 18000).remainingSec).toBe(2)
    expect(tick(s, 19000)).toBe(s)
    s = advance(s, 20000)
    expect([s.phase, s.timer.ownerRowId]).toEqual(['working', s.rows[1].id])
    expect(s.timer.deadline).toBe(22000)
    s = tick(tick(s, 21000), 22000)
    expect(s.phase).toBe('complete')
    expect(s.status).toBe('active')
    expect(s.rows.map(row => row.actual)).toEqual([2, 2])
    expect(tick(s, 23000)).toBe(s)
    const saved = advance(s, 23100)
    expect(validateSession(saved)).toMatchObject({ status: 'completed' })
    expect(advance(saved, 23101)).toBe(saved)
  })
  it('gives zero-rest switches the same pre-Go pause', () => {
    const s = tick(interval({ restSec: 0 }), 2000)
    expect(s).toMatchObject({ phase: 'ready', timer: null })
    expect(advance(s, 8000).timer).toMatchObject({ startedAt: 8000, ownerRowId: s.rows[1].id })
    expect(s.rows[1].actual).toBeNull()
  })
  it.each(['time', 'reps'])('starts a different %s drill on Go and never infers a rep result', mode => {
    const a = one('time', { side: 'both', sets: 1, durationSec: 2, restSec: 2 })
    a.drills.push({ ...assignment().drills.find(d => d.mode === mode), id: 'second' })
    let s = command(start(a), 'START', 0)
    s = tick(tick(s, 2000), 4000)
    expect(s.phase).toBe('ready')
    expect(s.rows[1]).toMatchObject({ status: 'pending', actual: null })
    s = advance(s, 10000)
    expect(s.phase).toBe('working')
    expect(advance(s, 10500)).toBe(s)
    if (mode === 'reps') {
      expect(advance(s, 70500, { roundComplete: true })).toBe(s)
      expect(command(s, 'DONE', 71000, { actual: 3 }).rows[1]).toMatchObject({ status: 'done', actual: 3 })
    }
  })
  it('discards the initial setup tap but preserves observed and resumed work', () => {
    const initial = interval({ durationSec: 20 })
    const arm = (s, now) => command(s, 'INTERRUPT_HANDS_FREE', now, { enabling: true })
    const fresh = arm(tick(initial, 2000), 3000)
    expect(fresh).toMatchObject({ phase: 'ready', timer: null })
    expect(fresh.rows[0]).toMatchObject({ status: 'pending', actual: null })
    expect(advance(fresh, 10000).timer.deadline).toBe(30000)
    const paused = arm(tick(initial, 2000), 4000)
    expect(paused.rows[0]).toMatchObject({ status: 'stopped', actual: 4 })
    expect(getSessionView(paused, 20000)).toMatchObject({ elapsedSec: 4, remainingSec: 16 })
    const resumed = command(paused, 'START', 20000)
    expect(arm(resumed, 21500).rows[0].actual).toBe(5.5)
  })
  it('rejects missing, late or stale coach commands and never acknowledges a watch-only row', () => {
    const s = start(one())
    expect(advance(s, 1000, { handsFreeSince: undefined })).toBe(s)
    expect(advance(s, 1000, { handsFreeSince: 1001 })).toBe(s)
    expect(advance(s, 1000, { rowId: 'other' })).toBe(s)
    expect(advance(s, 1000, { expectedPhase: 'rest' })).toBe(s)
    const watch = start(one('watch'))
    expect(advance(watch, 1000)).toBe(watch)
  })
  it('skipping a rest or warm-up while guided cannot jump ahead of instructions', () => {
    const rest = tick(interval(), 2000)
    expect(command(rest, 'START_AFTER_REST', 2500, { handsFreeSince: 2000 }))
      .toMatchObject({ phase: 'ready', timer: null })
    const warmup = createStartedSession({ ...one(), note: 'Warm up for 20 seconds.' }, { id: 'warm', now: 0 })
    const skipped = command(warmup, 'START_AFTER_WARMUP', 3000, { handsFreeSince: 0 })
    expect(skipped).toMatchObject({ phase: 'ready', timer: null, handledWarmupCue: warmup.warmup.cue })
    expect(skipped.warmup).toBeUndefined()
    expect(validateSession(skipped)).toEqual(skipped)
  })
  it('waits for expiry of timed warm-up and cooldown, then advances without awarding unobserved work', () => {
    const plan = { ...one('time', { durationSec: 2 }), note: 'Warm up for 20 seconds. Cool down for 10 seconds.' }
    let s = createStartedSession(plan, { id: 'paced', now: 0 })
    s = command(s, 'INTERRUPT_HANDS_FREE', 2700, { enabling: true })
    expect(s.warmup).toMatchObject({ elapsedSec: 0, startedAt: null })
    s = advance(s, 11000)
    expect(s.warmup.startedAt).toBe(11000)
    expect(advance(s, 30900)).toBe(s)
    expect(advance(s, 31000, { handsFreeObservedAt: 20000 })).toBe(s)
    s = advance(s, 31000)
    expect(s).toMatchObject({ phase: 'ready', timer: null })
    s = tick(advance(s, 36000), 38000)
    expect(s.phase).toBe('cooldown')
    s = advance(s, 42000)
    expect(s.cooldown).toMatchObject({ begun: true, startedAt: 42000 })
    expect(advance(s, 51900)).toBe(s)
    expect(advance(s, 52000, { roundComplete: true })).toBe(s)
    expect(validateSession(advance(s, 52000))).toMatchObject({ status: 'completed', cooldownSeconds: 10 })
  })
  it('runs three one-minute coach rounds for open warm-up, free play and cooldown', () => {
    const plan = { ...one('watch', { mode: 'practice' }), note: 'Warm up with easy movement. Cool down with a walk.' }
    const advanceRound = (s, now) => advance(s, now, { roundComplete: true })
    let s = createStartedSession(plan, { id: 'untimed', now: 0 })
    expect(advanceRound(s, 59999)).toBe(s)
    s = advanceRound(s, 60200)
    expect(s.phase).toBe('ready')
    s = advance(s, 70000)
    expect(advanceRound(s, 129999)).toBe(s)
    s = advanceRound(s, 130250)
    expect(s.rows[0]).toMatchObject({ status: 'done', actual: null, practiceSeconds: 60 })
    expect(s.phase).toBe('cooldown')
    s = advance(s, 140000)
    expect(advanceRound(s, 199999)).toBe(s)
    expect(validateSession(advanceRound(s, 200900))).toMatchObject({ status: 'completed', cooldownSeconds: 60 })
  })
  it('pauses after a foreground gap and cannot silently truncate longer open-ended practice', () => {
    const s = command(start(one('watch', { mode: 'practice' })), 'START', 0)
    expect(advance(s, 65000, { handsFreeSince: 63500, roundComplete: true })).toBe(s)
    const missed = { handsFreeSince: 0, handsFreeObservedAt: 23000 }
    expect(advance(s, 62000, { ...missed, roundComplete: true })).toBe(s)
    const paused = command(s, 'TICK', 62000, missed)
    expect(getSessionView(paused, 72000)).toMatchObject({ practicePaused: true, practiceSeconds: 23 })
    expect(advance(paused, 73000, { roundComplete: true })).toBe(paused)
    const resumed = advance(paused, 74000)
    expect(advance(resumed, 111001, { roundComplete: true }).rows[0].practiceSeconds).toBe(60)
    const long = command(s, 'INTERRUPT_HANDS_FREE', 80000, { enabling: true })
    const running = advance(long, 86000)
    expect(advance(running, 87000, { roundComplete: true })).toBe(running)
  })
  it('requires review after a missed heartbeat and keeps the last observed duration', () => {
    let s = tick(interval({ durationSec: 8 }), 1000)
    s = tick(s, 5000)
    expect(s.phase).toBe('review')
    expect(s.timer.reviewElapsed).toBe(1)
    expect(s.rows[0].actual).toBeNull()
  })
  it('cannot turn a background gap into guided work by enabling after a return', () => {
    let s = command(interval({ durationSec: 20 }), 'TICK', 1000)
    s = command(s, 'BACKGROUND', 1600)
    s = command(s, 'RECONCILE', 14000)
    s = tick(s, 15000)
    expect(s.phase).toBe('review')
    expect(s.timer.reviewElapsed).toBeCloseTo(1.6)
    expect(s.rows[0].status).not.toBe('done')
  })
  it('pauses a late rest heartbeat and resumes from the explicit restart', () => {
    let s = tick(interval({ restSec: 5 }), 2000)
    s = tick(s, 3000)
    s = tick(s, 8000)
    expect(s.timer).toMatchObject({ paused: true, remainingSec: 4 })
    s = command(s, 'RESUME_REST', 30000)
    for (let now = 31000; now <= 34000; now += 1000) s = tick(s, now)
    expect(s.phase).toBe('ready')
    expect(s.rows[1].status).toBe('pending')
  })
  it('checkpoints an interruption during work or rest without advancing again', () => {
    let s = tick(interval(), 1000)
    expect(command(s, 'INTERRUPT_HANDS_FREE', 1400).rows[0]).toMatchObject({ status: 'stopped', actual: 1.4 })
    s = tick(s, 2000)
    s = command(s, 'INTERRUPT_HANDS_FREE', 2900)
    expect(s.timer).toMatchObject({ paused: true, remainingSec: 1.1 })
    expect(tick(s, 6000).rows[1].status).toBe('pending')
  })
})
