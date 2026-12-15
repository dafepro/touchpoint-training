import { useEffect, useState } from 'react'
import Icon from './Icon.jsx'
import PlayPauseIcon from './PlayPauseIcon.jsx'
import { formatClock } from './ui.jsx'
import { COACH_VOICES } from '../lib/coach-voices.js'

// The target stays visible during instructions. Only the three count replaces
// the digits. The full work clock returns as Go plays.
export function CoachLead({ coach, seconds }) {
  const loading = coach.status === 'loading'
  const listening = loading || coach.stage === 'listen'
  const caption = !listening ? 'Starting in' : coach.speaking ? 'Listen · Timer stopped' : 'Wait for Go'
  return (
    <div className="qt-control-top pb-coach-lead">
      <div className="qt-control-readout" role="status">
        <p className="qt-control-caption">{caption}</p>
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
  // Cached instructions and countdown beats start almost immediately. Don't
  // flash the preparation label between them or announce it to screen readers.
  const waiting = coach?.waiting
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    if (!waiting) return setSlow(false)
    const timer = setTimeout(() => setSlow(true), 400)
    return () => clearTimeout(timer)
  }, [waiting])
  if (!coach) return null
  const { status, speaking, toggle, replay } = coach
  const active = status === 'on'
  const voice = COACH_VOICES.find(voice => voice.id === coach.voice)
  const hint = {
    off: timed ? 'Guide & auto-start' : 'Guide me',
    on: waiting && slow ? 'Preparing…' : timed ? 'Auto' : 'On',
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
