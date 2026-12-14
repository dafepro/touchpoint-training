import Icon from './Icon.jsx'
import PlayPauseIcon from './PlayPauseIcon.jsx'
import { formatClock } from './ui.jsx'
import { COACH_VOICES } from '../lib/coach-voices.js'

// The target stays visible during instructions. Only the three count replaces
// the digits. The full work clock returns as Go plays.
export function CoachLead({ coach, seconds }) {
  const loading = coach.status === 'loading'
  const listening = loading || coach.stage === 'listen'
  return (
    <div className="qt-control-top pb-coach-lead">
      <div className="qt-control-readout" role="status">
        <p className="qt-control-caption">{loading ? 'Wait for Go' : listening ? 'Listen · Timer stopped' : 'Starting in'}</p>
        <div className="qt-control-measure">
          {listening ? <strong>{formatClock(seconds)}</strong> : <>
            <strong className="pb-beat" key={coach.stage}>{coach.stage}</strong>
            <span>Then {formatClock(seconds)}</span>
          </>}
        </div>
      </div>
      {loading ? (
        <button className="qt-control-play" type="button" onClick={coach.toggle}>Cancel</button>
      ) : (
        <button className="qt-control-play" type="button" aria-label="Pause instructions" onClick={coach.cancel}>
          <PlayPauseIcon playing /> Pause
        </button>
      )}
    </div>
  )
}

export default function AudioCoach({ coach, timed }) {
  if (!coach) return null
  const { status, speaking, toggle, replay } = coach
  const active = status === 'on'
  const voice = COACH_VOICES.find(voice => voice.id === coach.voice)
  const hint = {
    off: timed ? 'Guide & auto-start' : 'Guide me',
    on: timed ? 'Auto' : 'On',
    loading: `Loading ${voice?.name ?? 'voice'}…`,
    error: 'Voice unavailable · Retry',
    interrupted: 'Audio interrupted · Retry'
  }[status]
  return (
    <div className="pb-coach-strip" data-on={active || undefined} data-loading={status === 'loading' || undefined}>
      <button className="pb-hands-free" type="button" aria-label="Audio coach"
        aria-pressed={active} aria-describedby="coach-hint coach-explanation" onClick={toggle}>
        <span className="pb-coach-wave" data-speaking={speaking || undefined} aria-hidden="true">
          <i /><i /><i /><i /><i />
        </span>
        <strong>Audio coach</strong>
        <small id="coach-hint" role="status">{hint}</small>
        <span className="qt-visually-hidden" id="coach-explanation">
          Listen first. The timer starts on Go. Timed work, rest and saving are automatic.
          Count your reps and tap Done. Keep the app open.
        </span>
        <span className="pb-hands-free-switch" aria-hidden="true"><i /></span>
      </button>
      {active && (
        <button className="pb-coach-repeat" type="button" onClick={replay} aria-label="Repeat instructions">
          <Icon name="replay" size={16} /> Repeat
        </button>
      )}
    </div>
  )
}
