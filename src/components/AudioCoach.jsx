import Icon from './Icon.jsx'

export default function AudioCoach({ coach, timed }) {
  if (!coach) return null
  const { status, speaking, toggle, replay, leadIn, cancel } = coach
  const active = status === 'on'
  const hint = {
    off: timed ? 'Voice + auto-log' : 'Hear the steps',
    on: timed ? 'Auto-log' : 'On',
    loading: 'Loading voice…',
    error: 'Voice unavailable · Retry',
    interrupted: 'Audio interrupted · Retry'
  }[status]
  return (
    <div className="pb-coach-strip" data-on={active || undefined}>
      <button className="pb-hands-free" type="button" aria-label="Audio coach"
        aria-pressed={active} aria-describedby="coach-hint coach-explanation" onClick={toggle}>
        <span className="pb-coach-wave" data-speaking={speaking || undefined} aria-hidden="true">
          <i /><i /><i /><i /><i />
        </span>
        <strong>Audio coach</strong>
        <small id="coach-hint" role="status">{leadIn == null ? hint : null}</small>
        <span className="qt-visually-hidden" id="coach-explanation">
          Hear drill instructions and countdowns. Timed sets log and restart automatically within a drill.
          Count and log your own reps. Keep the app open.
        </span>
        <span className="pb-hands-free-switch" aria-hidden="true"><i /></span>
      </button>
      {active && (leadIn == null ? (
        <button className="pb-coach-repeat" type="button" onClick={replay} aria-label="Repeat instructions">
          <Icon name="replay" size={16} /> Repeat
        </button>
      ) : (
        <button className="pb-coach-repeat" type="button" onClick={cancel}>Wait for me</button>
      ))}
    </div>
  )
}
