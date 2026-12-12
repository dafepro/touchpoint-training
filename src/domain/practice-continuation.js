import { durationLabel } from './drill-selection.js'
import { sessionTimestamp } from './player-history.js'
import { timeForReview } from './session.js'
import { prescribedCooldown, prescribedWarmup } from './practice-timing.js'

export function isUnfinishedSession(session) {
  if (!session || session.superseded) return false
  if (session.status === 'active') return true
  // History calls a fully logged but below-target attempt partial, too.
  // Home and Recent only offer Continue when something was left to do.
  return session.status === 'partial' &&
    (Boolean(session.continuation) || session.rows?.some(row => row.status !== 'done') === true)
}

export function homeContinuation(activeSession, sessions = []) {
  if (isUnfinishedSession(activeSession)) return activeSession
  let latest = null
  for (const session of sessions) {
    if (isUnfinishedSession(session) && (!latest || sessionTimestamp(session) >= sessionTimestamp(latest))) latest = session
  }
  return latest
}

const duration = seconds => seconds > 0 ? durationLabel(seconds) : '0 sec'

export function continuationDetail(session) {
  if (!session) return ''
  const saved = session.continuation
  const phase = saved?.phase || session.phase
  if (phase === 'warmup' || phase === 'cooldown') {
    const interval = session[phase]
    const prescription = interval || (phase === 'warmup' ? prescribedWarmup : prescribedCooldown)(session.assignment)
    const elapsed = Math.floor(saved?.elapsedSec ?? interval?.elapsedSec ?? 0)
    const title = phase === 'warmup' ? 'Warm-up' : 'Cooldown'
    if (phase === 'cooldown' && !(saved || interval)?.begun) return title
    return prescription?.durationSec == null ? `${title} · ${duration(elapsed)} practiced`
      : `${title} · ${duration(Math.max(0, prescription.durationSec - elapsed))} left`
  }
  const row = session.rows?.find(item => item.id === session.currentRowId) || session.rows?.find(item => item.status !== 'done')
  const drill = session.assignment?.drills?.find(item => item.id === row?.drillId)
  if (!row || !drill) return 'Ready to finish'
  const set = `Set ${row.setNumber} of ${drill.sets}`
  const side = row.side && `${row.side === 'left' ? 'Left' : 'Right'} foot`
  let amount
  if (phase === 'rest') {
    const remaining = Math.ceil(saved?.remainingSec ?? session.timer.remainingSec)
    return [`Rest · ${duration(remaining)} left`, `Next: ${drill.title}`, set, side].filter(Boolean).join(' · ')
  }
  if (row.mode === 'reps') amount = `${row.actual ?? 0} of ${row.target} reps`
  else if (row.mode === 'time') {
    const timer = session.timer
    const seconds = phase === 'review' ? timeForReview(session) : timer?.kind === 'work'
      ? timer.elapsedBefore + Math.max(0, timer.observedAt - timer.startedAt) / 1000 : row.actual
    amount = phase === 'review' ? `Review ${duration(Math.floor(seconds || 0))}` : `${Math.floor(seconds || 0)} of ${row.target} sec`
  } else if (row.mode === 'practice') {
    const seconds = Math.floor(session.practiceTimer?.elapsedBefore ?? row.practiceSeconds ?? 0)
    if (seconds > 0) amount = `${duration(seconds)} practiced`
  }
  const title = session.origin === 'single-drill' && drill.title === session.assignment.title ? null : drill.title
  return [title, set, side, amount].filter(Boolean).join(' · ')
}
