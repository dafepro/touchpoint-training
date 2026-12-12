import { recordedReps, sessionPracticeTime, setResults } from '../domain/player-history.js'
import { formatClock } from './ui.jsx'

export function RecordedWork({ session }) {
  const time = sessionPracticeTime(session)
  const reps = recordedReps(session.rows)
  const showTime = session.rows?.some(row => ['practice', 'time'].includes(row.mode))
  const selfPacedDrill = session.origin === 'single-drill' && session.rows.every(row => row.mode === 'practice')
  const cooldown = session.cooldownSeconds
  if (!showTime && reps == null && cooldown === undefined) return null
  return (
    <div className="qt-recorded-work" aria-label="Recorded work">
      {showTime && (
        <div>
          <strong>{time.measuredRows ? formatClock(Math.floor(time.seconds)) : '—'}</strong>
          <span>{time.measuredRows ? (selfPacedDrill ? 'Time practiced' : 'Timed work') : 'No time recorded'}</span>
        </div>
      )}
      {reps != null && <div><strong>{reps}</strong><span>Reps recorded</span></div>}
      {cooldown !== undefined && <small>{cooldown === null ? 'Cooldown skipped' : `Cooldown · ${formatClock(Math.floor(cooldown))}`}</small>}
    </div>
  )
}

export default function SessionRecap({ session, completed, total, label, standaloneDrill = false }) {
  const result = session ? setResults(session.rows) : { full: completed, partial: 0, total }
  const { full, partial } = result
  const fullPercent = result.total ? 100 * full / result.total : 0
  const partialPercent = result.total ? 100 * partial / result.total : 0
  const measuredSet = row => ['time', 'reps'].includes(row.mode)
  const unit = session?.rows.some(measuredSet)
    ? (session.rows.every(measuredSet) ? 'sets complete' : 'steps complete')
    : label
  const showSetProgress = !standaloneDrill || !session?.rows.every(row => row.mode === 'practice')
  return (
    <div className={showSetProgress ? 'qt-recap' : 'qt-recap qt-recap--single-metric'}>
      {showSetProgress && (
        <div className="qt-recap-progress">
          <svg viewBox="0 0 100 100" aria-hidden="true">
            <circle className="qt-recap-track" cx="50" cy="50" r="42" />
            {partial > 0 && <circle className="qt-recap-partial" cx="50" cy="50" r="42" pathLength="100"
              strokeDasharray={`${partialPercent} 100`} strokeDashoffset={-fullPercent} />}
            <circle className="qt-recap-fill" opacity={full ? 1 : 0} cx="50" cy="50" r="42"
              pathLength="100" strokeDasharray={`${fullPercent} 100`} />
          </svg>
          <div>
            <strong>{full}<span> / {result.total}</span></strong>
            <span>{unit}</span>
            {partial > 0 && <small>{partial} partial</small>}
          </div>
        </div>
      )}
      {session && <RecordedWork session={session} />}
      {!standaloneDrill && session?.assignment?.drills?.length > 0 && (
        <ol className="qt-recap-drills" aria-label="Drill summary">
          {session.assignment.drills.map(drill => {
            const rows = session.rows.filter(row => row.drillId === drill.id)
            const tally = setResults(rows)
            return (
              <li key={drill.id}>
                <div>
                  <span>{drill.title}</span>
                  <small>{tally.full} / {rows.length}{tally.partial > 0 && ` · ${tally.partial} partial`}</small>
                </div>
                <div className="qt-recap-track-line" aria-hidden="true">
                  {tally.partial > 0 && <b style={{ width: `${100 * (tally.full + tally.partial) / rows.length}%` }} />}
                  <i style={{ transform: `scaleX(${rows.length ? tally.full / rows.length : 0})` }} />
                </div>
              </li>
            )
          })}
        </ol>
      )}
    </div>
  )
}
