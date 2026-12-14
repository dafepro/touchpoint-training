import { createPortal } from 'react-dom'
import Icon from './Icon.jsx'
import { COACH_ROUND_SECONDS } from '../domain/session.js'
import AudioCoach, { CoachLead } from './AudioCoach.jsx'
import PlayPauseIcon from './PlayPauseIcon.jsx'
import { formatClock } from './ui.jsx'

export default function PracticeCooldown({ coach, fieldControls, practice, cooldown, disabled, onStart, onPause, onSave, onBack, onQuit, onUndo }) {
  const { elapsedSec, durationSec, startedAt, begun } = cooldown
  const loading = coach?.status === 'loading'
  const guided = coach?.status === 'on' || loading
  const timed = durationSec !== null
  const round = coach?.round || (loading && !timed && cooldown.elapsedSec < COACH_ROUND_SECONDS)
  const seconds = round ? Math.max(0, COACH_ROUND_SECONDS - Math.floor(elapsedSec)) : timed ? Math.ceil(durationSec - elapsedSec) : Math.floor(elapsedSec)
  const complete = timed && seconds === 0
  const running = startedAt !== null && !complete
  const caption = coach?.stage === 'go' ? 'Go!' : complete ? 'Cooldown complete' : !begun ? 'Cooldown timer' : !running ? 'Paused' : timed || coach?.round ? 'Time remaining' : 'Time elapsed'
  const dock = (
    <section className="qt-workout-controls" data-layout="playbook" data-coach-stage={coach?.stage || undefined} data-phase="cooldown" aria-label="Cooldown controls">
      {loading || coach?.preparing ? <CoachLead coach={coach} seconds={seconds} /> : (
      <div className="qt-control-top">
        <div className="qt-control-readout">
          <p className="qt-control-caption" role="status">{caption}</p>
          <div className="qt-control-measure"><strong role="timer">{formatClock(seconds)}</strong></div>
        </div>
        {!guided && !begun && onUndo && (
          <button type="button" className="pb-cooldown-undo" disabled={disabled} onClick={onUndo}>
            <Icon name="undo" size={15} /> Undo last {practice.drills.every(drill => drill.mode === 'practice') ? 'drill' : 'set'}
          </button>
        )}
        {(guided || begun) && !complete && (
          <button type="button" className="qt-control-play" disabled={disabled} onClick={running ? onPause : guided ? coach.resume : onStart}>
            <PlayPauseIcon playing={running} /> {running ? 'Pause' : 'Resume'}
          </button>
        )}
      </div>)}
      {timed && <progress className="pb-warmup-progress" value={elapsedSec} max={durationSec} aria-hidden="true" />}
      <div className="pb-cooldown-actions">
        <button type="button" className="qt-control-quit" aria-label="Quit practice" disabled={!onQuit || disabled} onClick={onQuit}>
          <Icon name="close" size={17} /><span>Quit</span>
        </button>
        {!begun && <button type="button" disabled={disabled} onClick={() => { coach?.cancel(); onSave() }}>Skip and save</button>}
        {(!guided || (begun && !running && !complete)) && <button type="button" className="qt-control-next" data-partial={begun && !complete || undefined} disabled={disabled} onClick={begun ? onSave : onStart}>
          <Icon name={begun ? 'check' : 'play'} size={17} />
          {complete ? 'Save practice' : begun ? 'Finish and save' : 'Start cooldown'}
        </button>}
      </div>
      <AudioCoach coach={coach} />
    </section>
  )
  return (
    <section className="qt-view qt-practice">
      <header className="qt-practice-header">
        <button type="button" className="qt-practice-back" onClick={onBack} aria-label="Back to practice, keeping your progress">
          <Icon name="back" /><span>{practice.title}</span>
        </button>
        {fieldControls}
      </header>
      <article className="qt-drill-card pb-warmup-card">
        <h1>Cooldown</h1>
        <p className="pb-movement">{cooldown.cue}</p>
      </article>
      {typeof document === 'undefined' ? dock : createPortal(dock, document.body)}
    </section>
  )
}
