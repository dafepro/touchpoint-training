import { clone, quantity, requireId, validateAssignment } from './content.js'

import { prescribedCooldown, prescribedWarmup } from './practice-timing.js'

const OBSERVED_GAP_MS = 2500
export const COACH_ROUND_SECONDS = 60
const ARM_GRACE_MS = 3000
export const sessionOrigins = Object.freeze({
  featured: 'Featured', assigned: 'Assigned', personal: 'Self-made', saved: 'Playbook',
  shared: 'Shared link', random: 'Surprise me', repeat: 'Repeat', 'single-drill': 'Single drill'
})
const phases = ['warmup', 'ready', 'working', 'review', 'rest', 'cooldown', 'complete']
const at = (value) => {
  if (!Number.isFinite(value) || value < 0) throw new Error('A valid timestamp is required')
  return value
}
const current = (session) => session.rows.find((row) => row.id === session.currentRowId)
const drillFor = (session, row) => session.assignment.drills.find((drill) => drill.id === row?.drillId)
const elapsed = (timer, now) => Math.max(0, timer.elapsedBefore + (now - timer.startedAt) / 1000)
function observedElapsed(timer, now) {
  if (timer.observedExpiry) return timer.target
  if (timer.interruptedElapsed != null) return timer.interruptedElapsed
  const observedAt = timer.observed && now - timer.observedAt <= OBSERVED_GAP_MS ? now : timer.observedAt
  return Math.min(86400, elapsed(timer, observedAt))
}
// Older reviews may have saved time on the wall clock, including hours spent
// outside the app. Offer only work supported by the last observation.
export function timeForReview(session) {
  if (session.continuation?.phase === 'review')
    return Math.min(session.continuation.elapsedSec, current(session)?.actual ?? 0)
  const timer = session.timer
  return Math.min(timer.reviewElapsed ?? 86400, observedElapsed(timer, timer.observedAt))
}
const timingInterrupted = (timer, now) =>
  timer.interruptedElapsed != null || !timer.observed || now - timer.observedAt > OBSERVED_GAP_MS
function reviewInterruptedTime(session, now) {
  const timer = session.timer
  timer.reviewElapsed = observedElapsed(timer, now)
  timer.observed = false
  session.phase = 'review'
}
const practiceElapsed = (timer, now) =>
  Math.min(86400, timer.elapsedBefore + (timer.paused ? 0 : Math.max(0, now - timer.startedAt) / 1000))
const intervalElapsed = (interval, now) => Math.min(interval.durationSec ?? 86400,
  interval.elapsedSec + (interval.startedAt === null ? 0 : Math.max(0, now - interval.startedAt) / 1000))
const checkpointPractice = (session, now) => {
  if (!session.practiceTimer) return
  const row = session.rows.find((row) => row.id === session.practiceTimer.ownerRowId)
  row.practiceSeconds = practiceElapsed(session.practiceTimer, now)
  row.status = 'stopped'
  row.prescriptionMet = false
  session.practiceTimer = null
}
const pending = (row) => row.status !== 'done'
function nextUnfinished(session, row) {
  const index = session.rows.indexOf(row)
  return session.rows.slice(index + 1).find(pending) || session.rows.find((item) => item !== row && pending(item))
}
export function createSession(assignment, { id, now }) {
  const snapshot = validateAssignment(assignment)
  requireId(id, 'Session ID')
  at(now)
  const rows = snapshot.drills
    .flatMap((drill) =>
      Array.from({ length: drill.sets }, (_, i) =>
        (drill.side === 'each' ? ['left', 'right'] : [null]).map((side) => ({
          id: `${drill.id}.${i + 1}.${side || 'both'}`,
          drillId: drill.id,
          setNumber: i + 1,
          side,
          mode: drill.mode,
          target: drill.mode === 'time' ? drill.durationSec : drill.mode === 'reps' ? drill.reps : null,
          actual: null,
          status: 'pending',
          prescriptionMet: false
        }))
      )
    )
    .flat()
  return {
    schemaVersion: 1,
    id,
    assignmentId: snapshot.id,
    assignmentRevision: snapshot.revision,
    assignment: snapshot,
    status: 'active',
    startedAt: now,
    endedAt: null,
    rows,
    currentRowId: rows[0].id,
    phase: 'ready',
    timer: null,
    appliedCommandIds: [],
    lastCompletion: null,
    lastActionAt: null,
    clockRevision: 0
  }
}
// A guided launch saves the practice immediately but leaves all clocks
// stopped until Go. The permission to advance is never written to storage.
export function createStartedSession(assignment, { id, now, commandId = `start-${id}`, audioLaunch = false }) {
  const session = createSession(assignment, { id, now })
  const prescription = prescribedWarmup(session.assignment)
  if (prescription) {
    session.phase = 'warmup'
    session.warmup = { ...prescription, elapsedSec: 0, startedAt: audioLaunch ? null : now }
    return session
  }
  if (audioLaunch) return session
  return reduceSession(session, { type: 'START', id: commandId, sessionId: id, rowId: session.currentRowId, now })
}
// Reopen the original prescription and its recorded quantities. Closed time never runs a clock.
export function resumeSavedSession(saved, now) {
  if (saved.status !== 'partial') throw new Error('Only partial sessions can be resumed.')
  const session = clone(saved)
  const checkpoint = session.continuation
  delete session.continuation
  delete session.superseded
  delete session.cooldownSeconds
  session.status = 'active'
  session.endedAt = null
  if (checkpoint?.phase === 'cooldown' || checkpoint?.phase === 'warmup') {
    session.phase = checkpoint.phase
    const cooldown = checkpoint.phase === 'cooldown'
    const prescription = cooldown ? prescribedCooldown(session.assignment) : prescribedWarmup(session.assignment)
    session[checkpoint.phase] = { ...prescription, elapsedSec: checkpoint.elapsedSec,
      startedAt: !cooldown || checkpoint.begun ? now : null,
      ...(cooldown && { begun: checkpoint.begun }) }
    return session
  }
  if (checkpoint?.phase === 'rest') {
    session.phase = 'rest'
    session.timer = { kind: 'rest', ownerRowId: checkpoint.ownerRowId, observedAt: now,
      deadline: now + checkpoint.remainingSec * 1000, remainingSec: checkpoint.remainingSec, paused: false }
    return session
  }
  // History also lets players revisit an already logged, below-target result.
  // Only reopen those rows when the original attempt had no sets left to do.
  if (!session.rows.some(pending))
    for (const row of session.rows) {
      if (!row.prescriptionMet) row.status = 'stopped'
    }
  const selected = current(session)
  const row = selected && pending(selected) ? selected : session.rows.find(pending)
  if (!row) throw new Error('This session has no remaining work.')
  Object.assign(session, { currentRowId: row.id, phase: 'ready', lastCompletion: null })
  if (checkpoint?.phase === 'review') {
    startTimedRow(session, row, now)
    session.phase = 'review'
    session.timer.observed = false
    session.timer.reviewElapsed = timeForReview(saved)
    if (checkpoint.observedExpiry) session.timer.observedExpiry = true
    return session
  }
  return reduceSession(session, { type: 'START', id: crypto.randomUUID(), sessionId: session.id, rowId: row.id, now })
}
function recordDestination(drill, next, cooldown) {
  if (!next) return cooldown ? 'cooldown' : 'finish'
  if (drill.restSec > 0) return 'rest'
  return next.drillId === drill.id ? 'next-set' : 'next-drill'
}
function record(session, row, actual, now) {
  const before = clone(row)
  checkpointPractice(session, now)
  row.actual = actual
  row.status = 'done'
  row.prescriptionMet = ['watch', 'practice'].includes(row.mode) || actual >= row.target
  session.lastCompletion = { rowId: row.id, before }
  session.lastActionAt = now
  const next = nextUnfinished(session, row)
  const drill = drillFor(session, row)
  const cooldown = !next && prescribedCooldown(session.assignment)
  const destination = recordDestination(drill, next, cooldown)
  session.currentRowId = next?.id || null
  session.timer = null
  session.phase = next ? 'ready' : 'complete'
  if (destination === 'cooldown') {
    session.phase = 'cooldown'
    session.cooldown = { ...cooldown, elapsedSec: 0, startedAt: null, begun: false }
  } else if (destination === 'rest') {
    const restSec = drill.restSec
    session.phase = 'rest'
    session.timer = {
      kind: 'rest',
      ownerRowId: row.id,
      observedAt: now,
      deadline: now + restSec * 1000,
      remainingSec: restSec,
      paused: false
    }
  }
}
function startTimedRow(session, row, now) {
  const elapsedBefore = row.actual || 0
  session.phase = 'working'
  session.lastActionAt = now
  session.lastCompletion = null
  session.timer = {
    kind: 'work', ownerRowId: row.id, startedAt: now, elapsedBefore, target: row.target,
    deadline: now + Math.max(0, row.target - elapsedBefore) * 1000, observed: true, observedAt: now
  }
  if (elapsedBefore >= row.target) {
    session.phase = 'review'
    session.timer.observed = false
    session.timer.reviewElapsed = elapsedBefore
  }
}

// Expiry records work but never starts another clock. The next row stays
// ready until its spoken directions and countdown have actually played.
function tickHandsFree(session, row, now, armedAt) {
  const timer = session.timer
  if (timer.kind === 'work') {
    if (timingInterrupted(timer, now)) {
      reviewInterruptedTime(session, now)
      return
    }
    if (now < timer.deadline) {
      timer.observedAt = now
      return
    }
    record(session, row, row.target, now)
  } else {
    if (timer.paused) return
    const observedAt = Math.max(armedAt, timer.observedAt ?? armedAt)
    if (now - observedAt > OBSERVED_GAP_MS) {
      timer.remainingSec = Math.max(0, Math.min(timer.remainingSec, (timer.deadline - observedAt) / 1000))
      timer.paused = true
      return
    }
    timer.observedAt = now
    if (now < timer.deadline) return
    session.phase = 'ready'
    session.timer = null
  }
}

// Warm-up, cooldown and free play have no countdown timer in session.timer.
// Their live coach keeps the same foreground observation window as timed work.
function missedCoachObservation(session, command) {
  const clock = session.warmup || session.cooldown || session.practiceTimer
  if (clock?.startedAt == null || clock.paused) return null
  const last = Math.max(clock.startedAt, command.handsFreeSince, command.handsFreeObservedAt ?? 0)
  return command.now - last > OBSERVED_GAP_MS ? last : null
}

function coachAction(session, { now, roundComplete, handsFreeSince }) {
  const { phase, warmup, cooldown, practiceTimer } = session
  const interval = warmup || cooldown
  const timer = interval || practiceTimer
  if (roundComplete) {
    // Never retrofit a one-minute target to a longer attempt, or claim
    // untimed work simply because the player returned after a pause.
    if (timer?.startedAt == null || timer.paused || timer.durationSec != null) return null
    const measure = interval ? intervalElapsed : practiceElapsed
    if (measure(timer, handsFreeSince) >= COACH_ROUND_SECONDS || measure(timer, now) < COACH_ROUND_SECONDS) return null
    return warmup ? 'START_AFTER_WARMUP' : cooldown ? 'FINISH' : 'DONE'
  }
  if (phase === 'ready') return 'START'
  if (phase === 'complete') return 'FINISH'
  if (practiceTimer?.paused) return 'RESUME_PRACTICE'
  if (!interval) return null
  if (interval.startedAt === null) return warmup ? 'RESUME_WARMUP' : 'START_COOLDOWN'
  if (interval.durationSec != null && intervalElapsed(interval, now) >= interval.durationSec)
    return warmup ? 'START_AFTER_WARMUP' : 'FINISH'
  return null
}

function reconcile(session, now, foreground) {
  const timer = session.timer
  if (!timer) return
  if (timer.kind === 'rest') {
    if (!timer.paused && now >= timer.deadline) {
      session.timer = null
      session.phase = session.currentRowId ? 'ready' : 'complete'
    }
    return
  }
  if (!foreground || !timer.observed || now - timer.observedAt > OBSERVED_GAP_MS)
    timer.interruptedElapsed ??= Math.min(86400, elapsed(timer, timer.observedAt))
  if (now >= timer.deadline) {
    // A continuous countdown can offer the prescribed time in one tap.
    // Recording still waits for the player unless hands-free mode is armed.
    session.phase = 'review'
    if (timer.interruptedElapsed == null) {
      timer.observedExpiry = true
      timer.observedAt = timer.deadline
    }
    timer.reviewElapsed = timer.interruptedElapsed ?? timer.target
    timer.observed = false
  } else if (foreground && timer.observed) {
    timer.observedAt = now
  }
}
export function reduceSession(original, command) {
  if (!original || original.status !== 'active' || command.sessionId !== original.id) return original
  requireId(command.id, 'Command ID')
  at(command.now)
  if (original.appliedCommandIds.includes(command.id)) return original
  const guided = Number.isFinite(command.handsFreeSince) && command.handsFreeSince <= command.now
  const roundComplete = command.type === 'ADVANCE_HANDS_FREE' && command.roundComplete
  if (command.type === 'ADVANCE_HANDS_FREE') {
    if (!guided || command.expectedPhase !== original.phase || command.rowId !== original.currentRowId ||
        missedCoachObservation(original, command) != null) return original
    const type = coachAction(original, command)
    if (!type) return original
    command = { ...command, type }
  } else if (['TICK', 'INTERRUPT_HANDS_FREE'].includes(command.type) && guided) {
    const missed = missedCoachObservation(original, command)
    if (missed != null) command = { ...command, type: 'INTERRUPT_HANDS_FREE', now: missed }
  }
  if (
    [
      'START',
      'DONE',
      'STOP',
      'SELECT_DRILL',
      'START_AFTER_REST',
      'START_AFTER_WARMUP',
      'START_COOLDOWN',
      'PAUSE_COOLDOWN',
      'PAUSE_WARMUP',
      'RESUME_WARMUP',
      'PAUSE_PRACTICE',
      'RESUME_PRACTICE',
      'ACKNOWLEDGE',
      'CONFIRM_REVIEW',
      'SKIP_REST',
      'PAUSE_REST',
      'RESUME_REST',
      'ADJUST_REST',
      'UNDO'
    ].includes(command.type) &&
    command.rowId !== original.currentRowId
  )
    return original
  if (command.rowId != null && command.rowId !== original.currentRowId) return original
  const session = clone(original)
  const row = current(session)
  const now = command.now
  const work = session.timer?.kind === 'work' ? session.timer : null
  let changed = true
  switch (command.type) {
    case 'START_COOLDOWN':
      if (session.phase !== 'cooldown' || session.cooldown.startedAt !== null ||
          session.cooldown.elapsedSec === session.cooldown.durationSec) return original
      session.cooldown.begun = true
      session.cooldown.startedAt = now
      break
    case 'PAUSE_COOLDOWN':
      if (session.phase !== 'cooldown' || session.cooldown.startedAt === null) return original
      session.cooldown.elapsedSec = intervalElapsed(session.cooldown, now)
      session.cooldown.startedAt = null
      break
    case 'PAUSE_WARMUP':
      if (session.phase !== 'warmup' || session.warmup.startedAt === null) return original
      session.warmup.elapsedSec = intervalElapsed(session.warmup, now)
      session.warmup.startedAt = null
      break
    case 'RESUME_WARMUP':
      if (session.phase !== 'warmup' || session.warmup.startedAt !== null) return original
      session.warmup.startedAt = now
      break
    case 'SELECT_DRILL': {
      if (session.phase === 'warmup') return original
      if (!row || row.drillId === command.drillId) return original
      const target = session.rows.find((item) => item.drillId === command.drillId && pending(item))
      if (!target) return original
      if (session.phase === 'working' || session.phase === 'review') {
        checkpointPractice(session, now)
        if (work) row.actual = observedElapsed(work, now)
        if (row.mode === 'reps' && command.actual != null) {
          quantity(command.actual, 'Actual repetitions', 10000)
          if (!Number.isInteger(command.actual)) throw new Error('Actual repetitions must be whole')
          row.actual = command.actual
        }
        row.status = 'stopped'
        row.prescriptionMet = false
      }
      session.currentRowId = target.id
      if (session.phase !== 'rest') {
        session.phase = 'ready'
        session.timer = null
      }
      break
    }
    case 'START_AFTER_WARMUP':
    case 'START_AFTER_REST':
    case 'START':
      if (!row || row.mode === 'watch') return original
      if (command.type === 'START_AFTER_WARMUP') {
        if (session.phase !== 'warmup') return original
        session.handledWarmupCue = session.warmup.cue
        delete session.warmup
      } else if (command.type === 'START_AFTER_REST') {
        if (session.phase !== 'rest') return original
        session.timer = null
      } else if (session.phase !== 'ready') return original
      if (guided && command.type !== 'START') {
        session.phase = 'ready'
        break
      }
      session.phase = 'working'
      session.lastActionAt = now
      session.lastCompletion = null
      if (row.mode === 'practice')
        session.practiceTimer = {
          ownerRowId: row.id,
          startedAt: now,
          elapsedBefore: row.practiceSeconds || 0,
          paused: false
        }
      if (row.mode === 'time') startTimedRow(session, row, now)
      break
    case 'PAUSE_PRACTICE':
      if (session.phase !== 'working' || !session.practiceTimer || session.practiceTimer.paused) return original
      session.practiceTimer.elapsedBefore = practiceElapsed(session.practiceTimer, now)
      session.practiceTimer.paused = true
      break
    case 'RESUME_PRACTICE':
      if (session.phase !== 'working' || !session.practiceTimer?.paused) return original
      session.practiceTimer.startedAt = now
      session.practiceTimer.paused = false
      break
    case 'DONE':
      if (session.phase === 'ready' && row?.mode === 'time' && row.status === 'stopped') {
        // Pausing checkpoints observed work. Finishing while paused records
        // exactly that checkpoint, never the target or time spent deciding.
        record(session, row, Math.floor(row.actual || 0), now)
        break
      }
      if (session.phase !== 'working') return original
      if (work && timingInterrupted(work, now)) {
        reviewInterruptedTime(session, now)
        break
      }
      if (row.mode === 'practice') {
        if (command.actual != null) throw new Error('Self-paced practice has no measured quantity')
        record(session, row, null, now)
        if (roundComplete) row.practiceSeconds = COACH_ROUND_SECONDS
        break
      }
      {
        // Rep edits and Done share the command queue. Resolve the amount here
        // so a tap on Done includes the last adjustment even before a repaint.
        const actual = command.actual ?? (work ? Math.floor(Math.min(elapsed(work, now), row.target)) : row.actual ?? row.target)
        quantity(actual, 'Actual work', row.mode === 'reps' ? 10000 : 86400)
        if (row.mode === 'reps' && !Number.isInteger(actual)) throw new Error('Actual repetitions must be whole')
        record(session, row, actual, now)
      }
      break
    case 'ACKNOWLEDGE':
      if (session.phase !== 'ready' || row?.mode !== 'watch') return original
      record(session, row, null, now)
      break
    case 'COUNT_REPS': {
      if (session.phase !== 'working' || row?.mode !== 'reps' || command.rowId !== row.id) return original
      const count = [1, -1].includes(command.delta)
        ? Math.max(0, Math.min(10000, (row.actual ?? row.target) + command.delta))
        : command.actual
      quantity(count, 'Actual repetitions', 10000)
      if (!Number.isInteger(count)) throw new Error('Actual repetitions must be whole')
      if (row.actual === count) return original
      row.actual = count
      row.status = 'stopped'
      break
    }
    case 'STOP':
      if (command.expectedPhase && command.expectedPhase !== session.phase) return original
      if (session.phase !== 'working' && session.phase !== 'review') return original
      if (work && session.phase === 'working' && timingInterrupted(work, now)) {
        reviewInterruptedTime(session, now)
        break
      }
      if (work && session.phase === 'working' && now >= work.deadline) {
        reconcile(session, now, true)
        break
      }
      checkpointPractice(session, now)
      if (work) row.actual = observedElapsed(work, now)
      row.status = 'stopped'
      row.prescriptionMet = false
      session.phase = 'ready'
      session.timer = null
      break
    case 'INTERRUPT_HANDS_FREE': {
      const interval = session.warmup || session.cooldown
      // Start practice starts the first clock immediately. A tap to turn on
      // the coach in those opening seconds means the player is still setting
      // up. Preserve all previously checkpointed time on resumed attempts.
      const fresh = (timer) => command.enabling && now - timer.startedAt <= ARM_GRACE_MS
      if (interval?.startedAt != null) {
        if (interval.elapsedSec || !fresh(interval)) interval.elapsedSec = intervalElapsed(interval, now)
        interval.startedAt = null
      } else if (session.practiceTimer && !session.practiceTimer.paused) {
        if (session.practiceTimer.elapsedBefore || !fresh(session.practiceTimer))
          session.practiceTimer.elapsedBefore = practiceElapsed(session.practiceTimer, now)
        session.practiceTimer.paused = true
      } else if (session.phase === 'working' && work) {
        if (row.status !== 'pending' || !fresh(work)) {
          row.actual = work.interruptedElapsed ?? observedElapsed(work, now)
          row.status = 'stopped'
        }
        session.phase = 'ready'
        session.timer = null
      } else if (session.phase === 'rest' && !session.timer.paused) {
        session.timer.remainingSec = Math.max(0, (session.timer.deadline - now) / 1000)
        session.timer.paused = true
      } else return original
      break
    }
    case 'TICK':
      if (session.phase === 'review') return original
      if (session.timer && guided)
        tickHandsFree(session, row, now, command.handsFreeSince)
      else reconcile(session, now, true)
      changed = !!original.timer
      break
    case 'CLOCK_CHANGE':
      if (
        !Number.isFinite(command.previousNow) ||
        command.previousNow < 0 ||
        !Number.isFinite(command.clockShiftMs) ||
        Math.abs(now - command.previousNow - command.clockShiftMs) > 1 ||
        command.clockRevision !== (session.clockRevision || 0)
      )
        return original
      session.clockRevision = (session.clockRevision || 0) + 1
      const interval = session.cooldown || session.warmup
      if (interval?.startedAt != null) {
        interval.elapsedSec = intervalElapsed(interval, command.previousNow)
        interval.startedAt = now
      }
      if (session.practiceTimer) {
        session.practiceTimer.elapsedBefore = practiceElapsed(session.practiceTimer, command.previousNow)
        session.practiceTimer.startedAt = now
      }
      if (session.lastActionAt !== null) session.lastActionAt = Math.max(0, session.lastActionAt + command.clockShiftMs)
      if (session.timer?.kind === 'rest') {
        if (command.clockShiftMs < 0) {
          const remaining = session.timer.paused
            ? session.timer.remainingSec
            : Math.max(0, Math.min(session.timer.remainingSec, (session.timer.deadline - command.previousNow) / 1000))
          session.timer.remainingSec = remaining
          session.timer.deadline = now + remaining * 1000
        }
        reconcile(session, now, false)
      } else if (work) {
        // Keep only observed work evidence. A new clock epoch cannot grant completion.
        const observed = observedElapsed(work, command.previousNow)
        work.elapsedBefore = observed
        work.startedAt = now
        work.observedAt = now
        work.deadline = now + Math.max(0, work.target - observed) * 1000
        work.observed = false
        work.reviewElapsed = observed
        session.phase = 'review'
      }
      break
    case 'RECONCILE':
      if (row?.mode === 'practice' && session.phase === 'working') {
        // Older sessions have no stopwatch. Start measuring from this resume.
        if (!session.practiceTimer)
          session.practiceTimer = {
            ownerRowId: row.id,
            startedAt: now,
            elapsedBefore: row.practiceSeconds || 0,
            paused: false
          }
        break
      }
      if (session.phase === 'review') return original
      reconcile(session, now, false)
      if (session.timer?.kind === 'work' && session.phase === 'working') {
        session.timer.observed = true
        session.timer.observedAt = now
      }
      changed = !!original.timer
      break
    case 'BACKGROUND':
      if (!work || session.phase === 'review') return original
      if (work.observed && now - work.observedAt <= OBSERVED_GAP_MS) work.observedAt = now
      work.observed = false
      work.interruptedElapsed ??= Math.min(86400, elapsed(work, work.observedAt))
      break
    case 'CONFIRM_REVIEW':
      if (session.phase !== 'review' || !work) return original
      quantity(command.actual, 'Confirmed actual seconds')
      record(session, row, command.actual, now)
      break
    case 'SKIP_REST':
      if (session.phase !== 'rest') return original
      session.phase = session.currentRowId ? 'ready' : 'complete'
      session.timer = null
      break
    case 'PAUSE_REST':
      if (session.phase !== 'rest' || session.timer.paused) return original
      if (now >= session.timer.deadline) {
        session.phase = session.currentRowId ? 'ready' : 'complete'
        session.timer = null
        break
      }
      session.timer.remainingSec = Math.max(0, (session.timer.deadline - now) / 1000)
      session.timer.paused = true
      break
    case 'RESUME_REST':
      if (session.phase !== 'rest' || !session.timer.paused) return original
      session.timer.deadline = now + session.timer.remainingSec * 1000
      session.timer.observedAt = now
      session.timer.paused = false
      break
    case 'ADJUST_REST':
      if (session.phase !== 'rest' || !Number.isFinite(command.deltaSec)) return original
      {
        const remaining = session.timer.paused ? session.timer.remainingSec : (session.timer.deadline - now) / 1000
        const adjusted = Math.max(0, Math.min(3600, remaining + command.deltaSec))
        session.timer.remainingSec = adjusted
        session.timer.deadline = now + adjusted * 1000
      }
      break
    case 'UNDO':
      if (session.phase === 'working' || session.phase === 'review' || !session.lastCompletion) return original
      {
        delete session.cooldown
        const previous = session.lastCompletion
        const index = session.rows.findIndex((item) => item.id === previous.rowId)
        session.rows[index] = clone(previous.before)
        session.currentRowId = previous.rowId
        session.phase = 'ready'
        session.timer = null
        session.lastCompletion = null
      }
      break
    case 'FINISH':
      // A history record has no running timers. Keep the exact interval that
      // Save and leave interrupted so resuming starts a fresh clock from it.
      if (command.saveForLater) {
        if (session.warmup || session.cooldown) {
          const interval = session.warmup || session.cooldown
          session.continuation = { phase: session.phase, elapsedSec: intervalElapsed(interval, now),
            ...(session.cooldown && { begun: interval.begun }) }
        } else if (session.phase === 'rest') {
          const timer = session.timer
          const remainingSec = timer.paused ? timer.remainingSec : Math.max(0, (timer.deadline - now) / 1000)
          if (remainingSec > 0) session.continuation = { phase: 'rest', ownerRowId: timer.ownerRowId, remainingSec }
        } else if (session.phase === 'review') {
          session.continuation = { phase: 'review', elapsedSec: timeForReview(session),
            ...(work.observedExpiry && { observedExpiry: true }) }
        }
      }
      delete session.warmup
      if (session.cooldown) {
        if (!session.continuation) session.cooldownSeconds = roundComplete ? COACH_ROUND_SECONDS
          : session.cooldown.begun ? intervalElapsed(session.cooldown, now) : null
        delete session.cooldown
      }
      checkpointPractice(session, now)
      if (work) {
        row.actual = observedElapsed(work, now)
        row.status = 'stopped'
        row.prescriptionMet = false
      }
      session.status = !session.continuation && session.rows.every((item) => item.status === 'done' && item.prescriptionMet)
        ? 'completed'
        : 'partial'
      session.endedAt = now
      session.phase = 'complete'
      session.timer = null
      break
    default:
      return original
  }
  if (!changed) return original
  if (!['TICK', 'RECONCILE', 'BACKGROUND', 'CLOCK_CHANGE'].includes(command.type))
    session.appliedCommandIds.push(command.id)
  return session
}
export function getSessionView(session, now) {
  at(now)
  const row = current(session)
  const drill = drillFor(session, row)
  const timer = session.timer
  const remainingSec =
    timer?.kind === 'work'
      ? Math.max(0, (timer.deadline - now) / 1000)
      : timer?.kind === 'rest'
        ? Math.max(0, timer.paused ? timer.remainingSec : (timer.deadline - now) / 1000)
        : session.phase === 'ready' && row?.mode === 'time' ? Math.max(0, row.target - (row.actual ?? 0)) : null
  const types = {
    cooldown: ['FINISH', 'Save practice'],
    warmup: ['START_AFTER_WARMUP', 'Start first drill'],
    ready:
      row?.mode === 'watch'
        ? ['ACKNOWLEDGE', 'Mark reviewed']
        : ['START', row?.mode === 'practice' ? 'Start drill' : 'Start set'],
    working: ['DONE', row?.mode === 'practice' ? 'Drill done' : 'Set done'],
    review: ['CONFIRM_REVIEW', 'Confirm elapsed set'],
    rest: row?.mode === 'watch'
      ? ['SKIP_REST', 'End rest']
      : ['START_AFTER_REST', `${row?.status === 'stopped' ? 'Resume' : 'Start'} ${row?.mode === 'practice' ? 'drill' : 'set ' + row?.setNumber}`],
    complete: ['FINISH', 'Finish session']
  }
  const [type, label] = types[session.phase]
  const nextRow = session.phase === 'rest' ? row : row && nextUnfinished(session, row)
  return {
    drill,
    nextDrill: nextRow && drillFor(session, nextRow),
    recordDestination: row && ['working', 'ready', 'review'].includes(session.phase)
      ? recordDestination(drill, nextRow, !nextRow && prescribedCooldown(session.assignment)) : null,
    observedExpiry: session.phase === 'review' && timer?.observedExpiry === true,
    currentRow: row || null,
    cooldown: session.cooldown ? { ...session.cooldown, elapsedSec: intervalElapsed(session.cooldown, now) } : null,
    warmup: session.warmup ? { ...session.warmup, elapsedSec: intervalElapsed(session.warmup, now) } : null,
    phase: session.phase,
    remainingSec,
    practiceSeconds: session.practiceTimer ? practiceElapsed(session.practiceTimer, now) : row?.practiceSeconds || 0,
    practicePaused: !!session.practiceTimer?.paused,
    elapsedSec:
      timer?.kind === 'work'
        ? session.phase === 'review'
          ? timeForReview(session)
          : elapsed(timer, now)
        : (row?.actual ?? 0),
    progress: {
      done: session.rows.filter((item) => item.status === 'done').length,
      total: session.rows.length,
      met: session.rows.filter((item) => item.prescriptionMet).length
    },
    allWorkRecorded: session.rows.every((item) => item.status === 'done'),
    prescriptionMet: session.rows.every((item) => item.prescriptionMet),
    primaryAction: { type, label },
    canUndo: !!session.lastCompletion && !['working', 'review'].includes(session.phase) && session.status === 'active'
  }
}
export function validateSession(session) {
  if (!session || session.schemaVersion !== 1) throw new Error('Unsupported session schema')
  requireId(session.id, 'Session ID')
  at(session.startedAt)
  if (session.coachAssignmentId != null) requireId(session.coachAssignmentId, 'Coach assignment ID')
  if (session.origin != null && !Object.hasOwn(sessionOrigins, session.origin)) throw new Error('Invalid session origin')
  const expected = createSession(session.assignment, { id: session.id, now: session.startedAt })
  if (session.origin === 'single-drill' && expected.assignment.drills.length !== 1)
    throw new Error('A single-drill session needs exactly one drill')
  if (session.assignmentId !== expected.assignmentId || session.assignmentRevision !== expected.assignmentRevision)
    throw new Error('Session assignment identity is inconsistent')
  if (!Array.isArray(session.rows) || session.rows.length !== expected.rows.length)
    throw new Error('Session rows do not match its snapshot')
  session.rows.forEach((row, index) => {
    const target = expected.rows[index]
    for (const key of ['id', 'drillId', 'setNumber', 'side', 'mode', 'target'])
      if (row[key] !== target[key]) throw new Error('Session row prescription changed')
    if (!['pending', 'done', 'stopped'].includes(row.status) || typeof row.prescriptionMet !== 'boolean')
      throw new Error('Invalid row result')
    if (row.practiceSeconds != null) {
      quantity(row.practiceSeconds, 'Practice seconds', 86400)
      if (row.mode !== 'practice' || row.status === 'pending')
        throw new Error('Practice duration needs a practiced row')
    }
    if (row.actual !== null) quantity(row.actual, 'Actual result', row.mode === 'reps' ? 10000 : 86400)
    if (row.mode === 'reps' && row.actual !== null && !Number.isInteger(row.actual))
      throw new Error('Actual reps must be whole')
    if (row.mode === 'practice' && row.actual !== null) throw new Error('Self-paced completion cannot claim a quantity')
    if (
      (row.status === 'pending' && row.actual !== null) ||
      (row.mode === 'watch' && (row.actual !== null || row.status === 'stopped'))
    )
      throw new Error('Row result is inconsistent with its status or mode')
    if (row.status === 'done' && !['watch', 'practice'].includes(row.mode) && row.actual === null)
      throw new Error('Completed work needs actual quantity')
    if (
      row.prescriptionMet !==
      (row.status === 'done' && (['watch', 'practice'].includes(row.mode) || row.actual >= row.target))
    )
      throw new Error('Prescription completion is inconsistent')
  })
  if (!phases.includes(session.phase) || !['active', 'completed', 'partial'].includes(session.status))
    throw new Error('Invalid session state')
  if (session.superseded !== undefined && (typeof session.superseded !== 'boolean' || session.status === 'active'))
    throw new Error('Invalid restarted session')
  if (session.continuation !== undefined) {
    const saved = session.continuation
    if (session.status !== 'partial' || !saved || !['warmup', 'cooldown', 'rest', 'review'].includes(saved.phase))
      throw new Error('Invalid saved continuation')
    const selected = current(session)
    if (saved.phase === 'cooldown') {
      const prescription = prescribedCooldown(session.assignment)
      if (!prescription || session.rows.some(pending) || session.currentRowId !== null || session.cooldownSeconds !== undefined ||
          typeof saved.begun !== 'boolean' || (!saved.begun && saved.elapsedSec !== 0))
        throw new Error('Invalid saved cooldown')
      quantity(saved.elapsedSec, 'Saved cooldown time', prescription.durationSec ?? 86400)
    } else {
      if (!selected || selected !== session.rows.find(item => item.drillId === selected.drillId && pending(item)))
        throw new Error('Saved continuation needs its unfinished set')
      if (saved.phase === 'warmup') {
        const prescription = prescribedWarmup(session.assignment)
        if (!prescription || selected !== session.rows[0] || session.rows.some(item => item.status !== 'pending') || session.lastCompletion)
          throw new Error('Invalid saved warm-up')
        quantity(saved.elapsedSec, 'Saved warm-up time', prescription.durationSec ?? 86400)
      } else if (saved.phase === 'rest') {
        if (session.rows.find(item => item.id === saved.ownerRowId)?.status !== 'done')
          throw new Error('Saved rest needs its recorded set')
        quantity(saved.remainingSec, 'Saved rest time', 3600)
      } else {
        if (selected.mode !== 'time') throw new Error('Saved time review needs a timed set')
        quantity(saved.elapsedSec, 'Saved review time', 86400)
      }
    }
    if (saved.observedExpiry !== undefined && (saved.observedExpiry !== true || saved.phase !== 'review' ||
        saved.elapsedSec !== selected?.target || selected.actual !== selected.target))
      throw new Error('Invalid saved timer expiry')
  }
  if (session.handledWarmupCue !== undefined && (typeof session.handledWarmupCue !== 'string' || session.handledWarmupCue.length > 2000))
    throw new Error('Invalid warm-up cue')
  if (session.phase === 'cooldown' || session.cooldown != null) {
    const timer = session.cooldown
    const prescribed = prescribedCooldown(session.assignment)
    if (session.phase !== 'cooldown' || session.status !== 'active' || !timer || !prescribed ||
        timer.cue !== prescribed.cue || timer.durationSec !== prescribed.durationSec ||
        session.rows.some(pending) || session.currentRowId !== null || session.timer || session.practiceTimer ||
        typeof timer.begun !== 'boolean' || (!timer.begun && (timer.elapsedSec !== 0 || timer.startedAt !== null)))
      throw new Error('Invalid practice cooldown')
    if (timer.startedAt !== null) at(timer.startedAt)
    quantity(timer.elapsedSec, 'Cooldown elapsed time', timer.durationSec ?? 86400)
  }
  if (session.cooldownSeconds !== undefined) {
    const prescribed = prescribedCooldown(session.assignment)
    if (!prescribed || session.status === 'active' || session.rows.some(pending)) throw new Error('Invalid cooldown result')
    if (session.cooldownSeconds !== null) quantity(session.cooldownSeconds, 'Cooldown time', prescribed.durationSec ?? 86400)
  }
  if (session.phase === 'warmup' || session.warmup != null) {
    const warmup = session.warmup
    if (session.phase !== 'warmup' || !warmup || session.status !== 'active' ||
        session.timer || session.practiceTimer || session.lastCompletion ||
        session.currentRowId !== session.rows[0].id || session.rows.some((item) => item.status !== 'pending') ||
        typeof warmup.cue !== 'string' || !warmup.cue.trim() || warmup.cue.length > 2000 ||
        (warmup.durationSec !== null && (!Number.isInteger(warmup.durationSec) || warmup.durationSec < 1 || warmup.durationSec > 86400))) {
      throw new Error('Invalid practice warm-up')
    }
    if (warmup.startedAt !== null) at(warmup.startedAt)
    quantity(warmup.elapsedSec, 'Warm-up elapsed time', warmup.durationSec ?? 86400)
  }
  if (session.phase === 'working' && current(session)?.mode === 'watch')
    throw new Error('Watch-only content cannot own a work phase')
  if (session.currentRowId !== null && !session.rows.some((row) => row.id === session.currentRowId))
    throw new Error('Unknown active row')
  if (
    !Array.isArray(session.appliedCommandIds) ||
    session.appliedCommandIds.length > 100000 ||
    session.appliedCommandIds.some((id) => typeof id !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/.test(id))
  )
    throw new Error('Invalid command history')
  if (session.lastActionAt !== null) at(session.lastActionAt)
  if (session.clockRevision != null && (!Number.isSafeInteger(session.clockRevision) || session.clockRevision < 0))
    throw new Error('Invalid clock revision')
  if (session.status === 'active') {
    if (session.endedAt !== null) throw new Error('Active work cannot have an end time')
    const selected = current(session)
    const unfinished = session.rows.some(pending)
    if (
      unfinished
        ? !selected ||
          selected !== session.rows.find((row) => row.drillId === selected.drillId && pending(row)) ||
          session.phase === 'complete'
        : session.currentRowId !== null || !['complete', 'cooldown'].includes(session.phase)
    )
      throw new Error('Active row and phase do not match unfinished work')
  }
  if (session.lastCompletion) {
    const saved = session.lastCompletion
    const expectedRow = expected.rows.find((row) => row.id === saved.rowId)
    if (!expectedRow || !saved.before || !['pending', 'stopped'].includes(saved.before.status))
      throw new Error('Invalid undo checkpoint')
    for (const key of ['id', 'drillId', 'setNumber', 'side', 'mode', 'target'])
      if (saved.before[key] !== expectedRow[key]) throw new Error('Undo checkpoint prescription changed')
    if (saved.before.prescriptionMet !== false) throw new Error('Undo checkpoint cannot fabricate work')
    if (session.rows.find((row) => row.id === saved.rowId)?.status !== 'done')
      throw new Error('Undo checkpoint must reference recorded work')
    if (saved.before.practiceSeconds != null) {
      quantity(saved.before.practiceSeconds, 'Undo practice seconds', 86400)
      if (expectedRow.mode !== 'practice' || saved.before.status === 'pending')
        throw new Error('Invalid undo practice duration')
    }
    if (saved.before.actual !== null) {
      quantity(saved.before.actual, 'Undo actual', expectedRow.mode === 'reps' ? 10000 : 86400)
      if (expectedRow.mode === 'reps' && !Number.isInteger(saved.before.actual))
        throw new Error('Undo actual reps must be whole')
    }
    if (expectedRow.mode === 'practice' && saved.before.actual !== null)
      throw new Error('Self-paced undo cannot claim a quantity')
    if (
      (saved.before.status === 'pending' && saved.before.actual !== null) ||
      (expectedRow.mode === 'watch' && (saved.before.status !== 'pending' || saved.before.actual !== null))
    )
      throw new Error('Undo checkpoint result is inconsistent')
  }
  if (session.status !== 'active') {
    at(session.endedAt)
    if (session.timer !== null || session.phase !== 'complete') throw new Error('Finished session cannot keep a timer')
    if (session.status === 'completed' && !session.rows.every((row) => row.prescriptionMet))
      throw new Error('Partial work cannot claim completion')
  }
  if (session.practiceTimer) {
    const timer = session.practiceTimer
    if (
      session.status !== 'active' ||
      session.phase !== 'working' ||
      current(session)?.mode !== 'practice' ||
      timer.ownerRowId !== session.currentRowId ||
      typeof timer.paused !== 'boolean' ||
      session.timer
    )
      throw new Error('Invalid practice stopwatch')
    at(timer.startedAt)
    quantity(timer.elapsedBefore, 'Practice elapsed checkpoint', 86400)
  }
  if (session.timer) {
    const timer = session.timer
    if (!['work', 'rest'].includes(timer.kind) || !session.rows.some((row) => row.id === timer.ownerRowId))
      throw new Error('Invalid timer owner')
    at(timer.deadline)
    if (timer.kind === 'work') {
      if (
        !['working', 'review'].includes(session.phase) ||
        timer.ownerRowId !== session.currentRowId ||
        current(session).mode !== 'time'
      )
        throw new Error('Work timer must own current timed row')
      at(timer.startedAt)
      at(timer.observedAt)
      quantity(timer.elapsedBefore, 'Elapsed checkpoint')
      if (timer.reviewElapsed != null) quantity(timer.reviewElapsed, 'Review elapsed checkpoint')
      if (timer.interruptedElapsed != null) quantity(timer.interruptedElapsed, 'Interrupted work checkpoint')
      if (timer.observedExpiry !== undefined && (timer.observedExpiry !== true || session.phase !== 'review' ||
          timer.observed || timer.interruptedElapsed != null || timer.reviewElapsed !== timer.target ||
          timer.observedAt < timer.deadline))
        throw new Error('Invalid observed timer expiry')
      if (timer.deadline !== timer.startedAt + Math.max(0, timer.target - timer.elapsedBefore) * 1000)
        throw new Error('Work deadline is inconsistent')
      if (timer.target !== current(session).target || typeof timer.observed !== 'boolean')
        throw new Error('Invalid work timer')
    } else {
      if (session.phase !== 'rest' || typeof timer.paused !== 'boolean') throw new Error('Rest timer needs rest phase')
      quantity(timer.remainingSec, 'Remaining rest', 3600)
      if (timer.observedAt != null) at(timer.observedAt)
      if (session.rows.find((row) => row.id === timer.ownerRowId).status !== 'done')
        throw new Error('Rest must belong to recorded work')
    }
  } else if (
    session.phase === 'rest' ||
    session.phase === 'review' ||
    (session.phase === 'working' && current(session)?.mode === 'time')
  )
    throw new Error('Timer phase needs a checkpoint')
  return clone(session)
}
