import { describe, expect, it } from 'vitest'
import { syntheticCatalog } from '../../fixtures/catalog.js'
import { createStartedSession, reduceSession, resumeSavedSession, validateSession } from './session.js'
import { continuationDetail, homeContinuation, isUnfinishedSession } from './practice-continuation.js'
import { emptyProgress, exportProgress, parseProgressExport } from '../storage/index.js'

function start({ id = 'run', note = '', mode = 'reps', sets = 2, side = 'both' } = {}) {
  const assignment = structuredClone(syntheticCatalog.assignments[0])
  assignment.note = note || undefined
  assignment.drills = [{ ...assignment.drills.find(item => item.mode === mode), sets, side }]
  return createStartedSession(assignment, { id, now: 0 })
}
function act(session, type, now, fields = {}) {
  return reduceSession(session, { sessionId: session.id, rowId: session.currentRowId,
    id: crypto.randomUUID(), type, now, ...fields })
}
const leave = (session, now) => act(session, 'FINISH', now, { saveForLater: true })
const reopen = saved => validateSession(resumeSavedSession(validateSession(saved), 600000))

describe('unfinished practice checkpoints', () => {
  it('resumes the exact side after a prior set was logged below target', () => {
    let session = start({ side: 'each' })
    session = act(session, 'DONE', 1000, { actual: 2 })
    session = act(session, 'START_AFTER_REST', 1100)
    session = act(session, 'COUNT_REPS', 1200, { actual: 3 })
    const saved = leave(session, 1500)
    for (const attempt of [session, saved, reopen(saved)]) {
      expect(continuationDetail(attempt)).toBe('Synthetic repetition example · Set 1 of 2 · Right foot · 3 of 4 reps')
      expect(attempt.currentRowId).toBe('synthetic-reps.1.right')
      expect(attempt.rows[0]).toMatchObject({ actual: 2, status: 'done', prescriptionMet: false })
    }
  })

  it('keeps rest and the upcoming set across a backup and a long break', () => {
    let session = act(start(), 'DONE', 1000)
    session = act(session, 'PAUSE_REST', 4000)
    const saved = leave(session, 30000)
    const [imported] = parseProgressExport(exportProgress({ ...emptyProgress(), sessions: [saved] })).sessions
    expect(continuationDetail(imported)).toBe('Rest · 7 sec left · Next: Synthetic repetition example · Set 2 of 2')
    expect(reopen(imported)).toMatchObject({ phase: 'rest', currentRowId: 'synthetic-reps.2.both',
      timer: { remainingSec: 7, deadline: 607000, ownerRowId: 'synthetic-reps.1.both' } })
    expect(() => validateSession({ ...saved, continuation: { ...saved.continuation, ownerRowId: saved.currentRowId } })).toThrow('Saved rest')
  })

  it('keeps warm-up and cooldown, including a cooldown that has not started', () => {
    let session = start({ note: 'Warm up for 2 minutes. Cool down for 1 minute.', sets: 1 })
    session = act(session, 'PAUSE_WARMUP', 10000)
    const warmup = leave(session, 99000)
    expect(continuationDetail(warmup)).toBe('Warm-up · 1 min 50 sec left')
    session = reopen(warmup)
    expect(session.warmup).toMatchObject({ elapsedSec: 10, startedAt: 600000 })
    session = act(session, 'START_AFTER_WARMUP', 601000)
    session = act(session, 'DONE', 602000)
    const unstarted = leave(session, 603000)
    expect(isUnfinishedSession(unstarted)).toBe(true)
    expect(reopen(unstarted).cooldown).toMatchObject({ begun: false, startedAt: null })
    session = act(session, 'START_COOLDOWN', 603000)
    const cooling = leave(session, 608000)
    expect(continuationDetail(cooling)).toBe('Cooldown · 55 sec left')
    expect(reopen(cooling).cooldown).toMatchObject({ begun: true, elapsedSec: 5, startedAt: 600000 })
    expect(isUnfinishedSession(act(session, 'FINISH', 608000))).toBe(false)
  })

  it('keeps an interrupted timed set in review without recording the time spent away', () => {
    let session = start({ mode: 'time' })
    session = act(session, 'TICK', 1000)
    session = act(session, 'BACKGROUND', 1200)
    session = act(session, 'RECONCILE', 7000)
    const saved = leave(session, 8000)
    const reopened = reopen(saved)
    expect(reopened.phase).toBe('review')
    const legacy = { ...saved, continuation: { ...saved.continuation, elapsedSec: 7200 } }
    expect(continuationDetail(legacy)).toContain('Review 1 sec')
    expect(continuationDetail(reopen(legacy))).toContain('Review 1 sec')
    expect(reopened.timer.reviewElapsed).toBe(session.timer.reviewElapsed)
    expect(reopened.rows[0].actual).toBe(1.2)
    expect(act(reopened, 'CONFIRM_REVIEW', 601000, { actual: 1 }).rows[0].actual).toBe(1)
  })

  it('uses recorded seconds in timed and standalone drill checkpoints', () => {
    const timed = act(start({ mode: 'time' }), 'STOP', 1700)
    expect(continuationDetail(leave(timed, 20000))).toContain('1 of 5 sec')
    const assignment = structuredClone(syntheticCatalog.assignments[0])
    const drill = { ...assignment.drills.find(item => item.mode === 'watch'), mode: 'practice' }
    assignment.title = drill.title
    assignment.drills = [drill]
    let single = { ...createStartedSession(assignment, { id: 'one-drill', now: 0 }), origin: 'single-drill' }
    single = act(single, 'PAUSE_PRACTICE', 5000)
    expect(continuationDetail(single)).toBe('Set 1 of 1 · 5 sec practiced')
    const reopened = reopen(leave(single, 65000))
    expect(continuationDetail(reopened)).toBe('Set 1 of 1 · 5 sec practiced')
    expect(reopened.practiceTimer).toMatchObject({ elapsedBefore: 5, startedAt: 600000 })
  })

  it('prioritizes the open session, then the most recent unfinished attempt', () => {
    const old = leave(start({ id: 'older' }), 1000)
    const latest = leave(start({ id: 'latest' }), 3000)
    const done = act(act(start({ id: 'below-target', sets: 1 }), 'DONE', 500, { actual: 1 }), 'FINISH', 4000)
    const superseded = { ...old, id: 'restarted', superseded: true, endedAt: 5000 }
    expect(done.status).toBe('partial')
    expect(isUnfinishedSession(done)).toBe(false)
    expect(isUnfinishedSession(validateSession(superseded))).toBe(false)
    expect(homeContinuation(null, [done, old, superseded, latest])).toBe(latest)
    const open = start()
    expect(homeContinuation(open, [latest])).toBe(open)
    expect(homeContinuation(null, [done, superseded])).toBeNull()
  })
})
