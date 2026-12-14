import { createPortal } from 'react-dom'
import Icon from './Icon.jsx'
import AudioCoach from './AudioCoach.jsx'
import PlayPauseIcon from './PlayPauseIcon.jsx'
import { formatClock, prescriptionLabel } from './ui.jsx'

export default function PracticeWarmup({ coach, fieldControls, practice, drill, warmup, disabled, onPause, onResume, onStart, onBack, onQuit }) {
  const timed = warmup.durationSec !== null
  const seconds = timed ? Math.ceil(warmup.durationSec - warmup.elapsedSec) : Math.floor(warmup.elapsedSec)
  const expired = timed && seconds === 0
  const paused = warmup.startedAt === null
  const target = drill.mode === 'practice' ? 'first drill' : 'set 1'
  const action = timed && !expired ? `Skip to ${target}` : `Start ${target}`
  const dock = (
    <section className="qt-workout-controls" data-layout="playbook" data-phase="warmup" aria-label="Warm-up controls">
      <div className="qt-control-top">
        <div className="qt-control-readout">
          <p className="qt-control-caption" role="status">{expired ? 'Warm-up timer finished' : paused ? 'Warm-up paused' : timed ? 'Warm-up remaining' : 'Warm-up elapsed'}</p>
          <div className="qt-control-measure"><strong role="timer">{formatClock(seconds)}</strong></div>
        </div>
        {!expired && (
          <button className="qt-control-play" type="button" disabled={disabled} onClick={paused ? onResume : onPause}>
            <PlayPauseIcon playing={!paused} /> {paused ? 'Resume' : 'Pause'}
          </button>
        )}
      </div>
      {timed && <progress className="pb-warmup-progress" value={warmup.elapsedSec} max={warmup.durationSec} aria-hidden="true" />}
      <div className="qt-control-row">
        <button className="qt-control-edge qt-control-quit" type="button" disabled={!onQuit} onClick={onQuit}>
          <Icon name="close" size={19} /><span>Quit</span>
        </button>
        <div className="qt-control-context">
          <small>Up next</small><strong className="pb-rest-drill">{drill.title}</strong>
          <small>{prescriptionLabel(drill)}</small>
        </div>
        <button className="qt-control-edge qt-control-next" type="button" disabled={disabled} onClick={onStart}>
          <Icon name="forward" size={20} /><span>{action}</span>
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
        <h1>Warm-up</h1>
        <p className="pb-movement">{warmup.cue}</p>
      </article>
      {typeof document === 'undefined' ? dock : createPortal(dock, document.body)}
    </section>
  )
}
