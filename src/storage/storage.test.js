import { afterEach, describe, expect, it } from 'vitest'
import { IDBFactory } from 'fake-indexeddb'
import { syntheticCatalog } from '../../fixtures/catalog.js'
import { createSession, reduceSession, selectCurrentAssignment } from '../domain/index.js'
import { createTrainingRepository, emptyProgress, exportProgress, mergeProgress, parseProgressExport, ProgressConflictError, validateProgress } from './index.js'
const repositories = []
afterEach(async () => { await Promise.all(repositories.splice(0).map(repo => repo.close())) })
const repository = (indexedDB = new IDBFactory()) => {
  const result = createTrainingRepository({ indexedDB }); repositories.push(result); return result
}
function activeState() {
  return { ...emptyProgress(), activeSession: createSession(selectCurrentAssignment(syntheticCatalog), { id: 'persist-test', now: 0 }) }
}
function finishedState() {
  const state = activeState()
  const session = reduceSession(state.activeSession, { type: 'FINISH', id: 'finish-command', sessionId: 'persist-test', now: 1000 })
  return { ...state, activeSession: null, sessions: [session] }
}
describe('isolated atomic local persistence', () => {
  it('writes and reopens the active session and timer together', async () => {
    const factory = new IDBFactory(); const first = repository(factory)
    let state = activeState()
    const timed = structuredClone(selectCurrentAssignment(syntheticCatalog))
    timed.drills = [timed.drills.find(drill => drill.mode === 'time')]
    state.activeSession = createSession(timed, { id: 'persist-timed', now: 0 })
    state.activeSession = reduceSession(state.activeSession, { type: 'START', id: 'start-timer', sessionId: 'persist-timed', rowId: state.activeSession.currentRowId, now: 0 })
    state = await first.save(state)
    expect(state.revision).toBe(1)
    await first.close()
    expect(await repository(factory).load()).toEqual(state)
  })
  it('serializes saves and refuses stale revisions from a second tab', async () => {
    const factory = new IDBFactory(); const a = repository(factory); const b = repository(factory)
    const stale = await b.load()
    const saved = await a.save(activeState())
    await expect(b.save(stale)).rejects.toBeInstanceOf(ProgressConflictError)
    expect(await b.load()).toEqual(saved)
    await expect(a.save(saved)).resolves.toMatchObject({ revision: 2 })
  })
  it('does not silently rewrite or delete saved history', async () => {
    const repo = repository(); const saved = await repo.save(finishedState())
    const changed = structuredClone(saved); changed.sessions[0].assignment.title = 'Synthetic changed title'
    await expect(repo.save(changed)).rejects.toThrow('immutable')
    await expect(repo.save({ ...saved, sessions: [] })).rejects.toThrow('immutable')
    expect(await repo.load()).toEqual(saved)
  })
  it('does not claim save success when IndexedDB is unavailable', async () => {
    const repo = repository(null)
    await expect(repo.save(activeState())).rejects.toThrow('not been saved')
  })
  it('preserves the active snapshot when finalizing, and refuses silent replacement', async () => {
    const repo = repository(); const saved = await repo.save(activeState())
    const final = reduceSession(saved.activeSession, { type: 'FINISH', id: 'finish', sessionId: saved.activeSession.id, now: 1000 })
    const changed = structuredClone(final); changed.assignment.title = 'Synthetic rewritten snapshot'
    await expect(repo.save({ ...saved, activeSession: null, sessions: [changed] })).rejects.toThrow('immutable')
    await expect(repo.save({ ...saved, activeSession: null })).rejects.toThrow('without finishing')
    await expect(repo.save({ ...saved, activeSession: null, sessions: [final] })).resolves.toMatchObject({ activeSession: null, sessions: [final] })
  })
  it('rejects unknown data schema without resetting or modifying input', () => {
    const unknown = { ...activeState(), schemaVersion: 999 }
    expect(() => validateProgress(unknown)).toThrow('Unsupported progress schema')
    expect(unknown.schemaVersion).toBe(999)
  })
})
describe('portable private progress exports', () => {
  it('round trips populated history and rejects broken formats and snapshots', () => {
    const state = finishedState()
    expect(parseProgressExport(exportProgress(state, { now: 2000 }))).toEqual(state)
    expect(() => parseProgressExport('{')).toThrow('not valid JSON')
    const data = JSON.parse(exportProgress(state)); data.schemaVersion = 99
    expect(() => parseProgressExport(JSON.stringify(data))).toThrow('Unsupported export')
    data.schemaVersion = 1; data.progress.sessions[0].rows[0].target = 999
    expect(() => parseProgressExport(JSON.stringify(data))).toThrow('prescription changed')
  })
  it('merges new immutable sessions and refuses collisions and active-work replacement', () => {
    const finished = finishedState()
    const merged = mergeProgress(emptyProgress(), finished)
    expect(merged.sessions).toEqual(finished.sessions)
    expect(mergeProgress(merged, finished).sessions).toHaveLength(1)
    const collision = structuredClone(finished); collision.sessions[0].endedAt = 9999
    expect(() => mergeProgress(merged, collision)).toThrow('immutable session')
    expect(() => mergeProgress(activeState(), finished)).toThrow('active session')
  })
  it('does not import inconsistent timer ownership or false completion', () => {
    const state = activeState()
    state.activeSession.rows[0].status = 'done'; state.activeSession.rows[0].prescriptionMet = true
    expect(() => validateProgress(state)).toThrow('actual quantity')
    const another = finishedState(); another.sessions[0].status = 'completed'
    expect(() => validateProgress(another)).toThrow('Partial work')
  })
  it('validates restored undo checkpoints before they can install invalid repetitions', () => {
    const state = activeState()
    const send = (type, now) => { state.activeSession = reduceSession(state.activeSession, { type, now, id: `${type}-${now}`, sessionId: state.activeSession.id, rowId: state.activeSession.currentRowId }) }
    send('START', 0); send('DONE', 1000)
    const backup = JSON.parse(exportProgress(state))
    backup.progress.activeSession.lastCompletion.before.actual = 0.5
    expect(() => parseProgressExport(JSON.stringify(backup))).toThrow('reps must be whole')
    const valid = parseProgressExport(exportProgress(state))
    valid.activeSession = reduceSession(valid.activeSession, { type: 'UNDO', id: 'undo-restored', now: 2000, sessionId: valid.activeSession.id, rowId: valid.activeSession.currentRowId })
    expect(() => validateProgress(valid)).not.toThrow()
    expect(valid.activeSession.rows[0].status).toBe('pending')
  })
  it('rejects restored pending quantities and watch-only athletic results before any action', () => {
    const state = activeState()
    const backup = JSON.parse(exportProgress(state))
    backup.progress.activeSession.rows[0].actual = 2
    expect(() => parseProgressExport(JSON.stringify(backup))).toThrow('inconsistent')
    backup.progress.activeSession.rows[0].actual = null
    backup.progress.activeSession.rows.find(row => row.mode === 'watch').actual = 0
    expect(() => parseProgressExport(JSON.stringify(backup))).toThrow('inconsistent')
  })
})

describe('explicit session removal', () => {
  it('discards only the active practice, including its timer, without creating history', async () => {
    const factory = new IDBFactory(), repo = repository(factory)
    const state = activeState()
    state.activeSession = reduceSession(state.activeSession, { type: 'START', id: 'begin-discard', sessionId: state.activeSession.id, rowId: state.activeSession.currentRowId, now: 0 })
    const saved = await repo.save(state)
    const removed = await repo.discardActive(saved.activeSession.id, saved.revision)
    expect(removed).toEqual({ ...emptyProgress(), revision: 2 })
    await repo.close()
    expect(await repository(factory).load()).toEqual(removed)
  })
  it('deletes one saved session while preserving another session and active work', async () => {
    const repo = repository(), state = finishedState()
    const other = structuredClone(state.sessions[0]); other.id = 'other-saved'
    state.sessions.push(other)
    state.activeSession = createSession(selectCurrentAssignment(syntheticCatalog), { id: 'keep-active', now: 2000 })
    const saved = await repo.save(state)
    const removed = await repo.deleteSession('persist-test', saved.revision)
    expect(removed.sessions).toEqual([other])
    expect(removed.activeSession).toEqual(saved.activeSession)
    expect(await repo.load()).toEqual(removed)
  })
  it('refuses stale revisions and mismatched session identity without deleting anything', async () => {
    const repo = repository(), saved = await repo.save(activeState())
    await expect(repo.discardActive('different', saved.revision)).rejects.toThrow('no longer active')
    await expect(repo.discardActive(saved.activeSession.id, 0)).rejects.toBeInstanceOf(ProgressConflictError)
    await expect(repo.deleteSession(saved.activeSession.id, saved.revision)).rejects.toThrow('no longer in history')
    expect(await repo.load()).toEqual(saved)
  })
  it('does not overwrite newer history with a stale deletion', async () => {
    const factory = new IDBFactory(), a = repository(factory), b = repository(factory)
    const saved = await a.save(finishedState())
    const newer = await a.save(saved)
    await expect(b.deleteSession(saved.sessions[0].id, saved.revision)).rejects.toBeInstanceOf(ProgressConflictError)
    expect(await a.load()).toEqual(newer)
  })
})

describe('continuing a saved session', () => {
  function repAttempt(id, reps) {
    const assignment = structuredClone(selectCurrentAssignment(syntheticCatalog))
    assignment.drills = [{ ...assignment.drills.find(drill => drill.mode === 'reps'), reps: 15, sets: 2, side: 'both' }]
    let session = { ...createSession(assignment, { id, now: 0 }), origin: 'assigned', coachAssignmentId: 'coach-task' }
    for (const type of ['START', 'COUNT_REPS']) {
      session = reduceSession(session, { type, id: crypto.randomUUID(), sessionId: id, rowId: session.currentRowId, actual: reps, now: 100 })
    }
    return session
  }
  const park = session => reduceSession(session, {
    type: 'FINISH', saveForLater: true, id: crypto.randomUUID(), sessionId: session.id, now: 200
  })
  it('switches between unfinished attempts atomically and preserves the original receipt if the resumed work is discarded', async () => {
    const repo = repository()
    const first = repAttempt('first-attempt', 8)
    const second = park(repAttempt('second-attempt', 4))
    const initial = await repo.save({ ...emptyProgress(), activeSession: first, sessions: [second] })
    const switched = await repo.continuePartial(second.id, initial.revision, 300)
    expect(switched.activeSession).toMatchObject({ id: second.id, coachAssignmentId: 'coach-task' })
    expect(switched.activeSession.rows[0].actual).toBe(4)
    expect(switched.sessions.map(s => s.id)).toEqual([first.id])
    expect(switched.sessions[0].rows[0].actual).toBe(8)
    expect(await repo.continuePartial(second.id, switched.revision, 350)).toEqual(switched)
    await expect(repo.continuePartial(first.id, initial.revision, 400)).rejects.toThrow(ProgressConflictError)
    await expect(repo.continuePartial('missing', switched.revision, 400)).rejects.toThrow('no longer unfinished')
    expect(await repo.load()).toEqual(switched)
    const again = await repo.continuePartial(first.id, switched.revision, 500)
    expect(again.activeSession.rows[0].actual).toBe(8)
    const discarded = await repo.discardActive(first.id, again.revision)
    expect(discarded.sessions.map(s => s.id).sort()).toEqual([first.id, second.id])
    expect(discarded.sessions.find(s => s.id === first.id)).toEqual(switched.sessions[0])
  })
  it.each(['active', 'saved'])('explicitly restarts a %s attempt while keeping all previous counts', async (source) => {
    const repo = repository()
    const old = repAttempt('eight-reps', 8)
    const initial = await repo.save({ ...emptyProgress(), activeSession: source === 'active' ? old : repAttempt('other-attempt', 5),
      sessions: source === 'saved' ? [park(old)] : [] })
    const next = await repo.restartSession(old.id, initial.revision, 300)
    expect(next.activeSession.id).not.toBe(old.id)
    expect(next.activeSession).toMatchObject({ assignment: old.assignment, origin: old.origin, coachAssignmentId: old.coachAssignmentId })
    expect(next.activeSession.rows[0].actual ?? 0).toBe(0)
    const archived = next.sessions.find(s => s.id === old.id)
    expect(archived.superseded).toBe(true)
    expect(archived.rows[0].actual).toBe(8)
    if (source === 'saved') {
      expect(next.sessions.find(s => s.id === 'other-attempt').rows[0].actual).toBe(5)
      const restored = mergeProgress(next, { ...emptyProgress(), sessions: initial.sessions })
      expect(restored.sessions.find(s => s.id === old.id)).toEqual(archived)
    }
    await expect(repo.restartSession(old.id, next.revision, 400)).rejects.toThrow('no longer unfinished')
    expect(await repo.load()).toEqual(next)
  })
  it('resumes an early final set at its actual count and restores the prior receipt on discard, even after restoring a backup', async () => {
    const assignment = structuredClone(selectCurrentAssignment(syntheticCatalog))
    assignment.drills = [{ ...assignment.drills.find(drill => drill.mode === 'reps'), sets: 1, side: 'both', reps: 10 }]
    let session = createSession(assignment, { id: 'early', now: 0 })
    const send = (type, id, actual) => {
      session = reduceSession(session, { type, actual, id, sessionId: session.id, rowId: session.currentRowId, now: 100 })
    }
    send('START', 'start')
    send('DONE', 'record', 4)
    send('FINISH', 'finish')
    expect(session.currentRowId).toBe(null)
    const repo = repository()
    const saved = await repo.save({ ...emptyProgress(), sessions: [session] })
    const reopened = await repo.resumePartial(session.id, saved.revision, 2000)
    expect(reopened.activeSession).toMatchObject({ id: session.id, phase: 'working', rows: [{ actual: 4 }] })
    expect(reopened.sessions).toHaveLength(0)
    await expect(repo.resumePartial(session.id, saved.revision, 2001)).rejects.toThrow(ProgressConflictError)
    await expect(repo.resumePartial(session.id, reopened.revision, 2001)).rejects.toThrow('Finish the open practice')
    const other = repository()
    const imported = await other.save(mergeProgress(emptyProgress(), parseProgressExport(exportProgress(reopened))))
    const restored = await other.discardActive(session.id, imported.revision)
    expect(restored.sessions).toEqual([session])
    expect(restored.activeSession).toBeNull()
    expect(restored.resumeCheckpoint).toBeUndefined()
  })

  it('continues a stopped timer without crediting time spent away', async () => {
    const assignment = structuredClone(selectCurrentAssignment(syntheticCatalog))
    assignment.drills = [assignment.drills.find(drill => drill.mode === 'time')]
    let session = createSession(assignment, { id: 'timer', now: 0 })
    session = reduceSession(session, { type: 'START', id: 'start', now: 0, sessionId: session.id, rowId: session.currentRowId })
    session = reduceSession(session, { type: 'FINISH', id: 'finish', now: 2000, sessionId: session.id })
    const repo = repository()
    const saved = await repo.save({ ...emptyProgress(), sessions: [session] })
    const next = await repo.resumePartial(session.id, saved.revision, 999999)
    expect(next.activeSession.timer).toMatchObject({ elapsedBefore: 2, startedAt: 999999 })
  })
})
