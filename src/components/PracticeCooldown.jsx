import { createPortal } from 'react-dom'
import Icon from './Icon.jsx'
import AudioCoach from './AudioCoach.jsx'
import PlayPauseIcon from './PlayPauseIcon.jsx'
import { formatClock } from './ui.jsx'

export default function PracticeCooldown({ coach, fieldControls, practice, cooldown, disabled, onStart, onPause, onSave, onBack, onQuit, onUndo }) {
  const { elapsedSec, durationSec, startedAt, begun } = cooldown
  const timed = durationSec !== null
  const seconds = timed ? Math.ceil(durationSec - elapsedSec) : Math.floor(elapsedSec)
  const complete = timed && seconds === 0
  const running = startedAt !== null && !complete
  const caption = complete ? 'Cooldown complete' : !begun ? 'Cooldown timer' : !running ? 'Paused' : timed ? 'Time remaining' : 'Time elapsed'
  const dock = (
    <section className="qt-workout-controls" data-layout="playbook" data-phase="cooldown" aria-label="Cooldown controls">
      <div className="qt-control-top">
        <div className="qt-control-readout">
          <p className="qt-control-caption" role="status">{caption}</p>
          <div className="qt-control-measure"><strong role="timer">{formatClock(seconds)}</strong></div>
        </div>
        {!begun && onUndo && (
          <button type="button" className="pb-cooldown-undo" disabled={disabled} onClick={onUndo}>
            <Icon name="undo" size={15} /> Undo last {practice.drills.every(drill => drill.mode === 'practice') ? 'drill' : 'set'}
          </button>
        )}
        {begun && !complete && (
          <button type="button" className="qt-control-play" disabled={disabled} onClick={running ? onPause : onStart}>
            <PlayPauseIcon playing={running} /> {running ? 'Pause' : 'Resume'}
          </button>
        )}
      </div>
      {timed && <progress className="pb-warmup-progress" value={elapsedSec} max={durationSec} aria-hidden="true" />}
      <div className="pb-cooldown-actions">
        <button type="button" className="qt-control-quit" aria-label="Quit practice" disabled={!onQuit || disabled} onClick={onQuit}>
          <Icon name="close" size={17} /><span>Quit</span>
        </button>
        {!begun && <button type="button" disabled={disabled} onClick={onSave}>Skip and save</button>}
        <button type="button" className="qt-control-next" data-partial={begun && !complete || undefined} disabled={disabled} onClick={begun ? onSave : onStart}>
          <Icon name={begun ? 'check' : 'play'} size={17} />
          {complete ? 'Save practice' : begun ? 'Finish and save' : 'Start cooldown'}
        </button>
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
