import { createPortal } from 'react-dom'
import Icon from './Icon.jsx'
import { COACH_ROUND_SECONDS } from '../domain/session.js'
import AudioCoach, { CoachLead } from './AudioCoach.jsx'
import PlayPauseIcon from './PlayPauseIcon.jsx'
import { formatClock, prescriptionLabel } from './ui.jsx'

export default function PracticeWarmup({ coach, fieldControls, practice, drill, warmup, disabled, onPause, onResume, onStart, onBack, onQuit }) {
  const loading = coach?.status === 'loading'
  const guided = coach?.status === 'on' || loading
  const timed = warmup.durationSec !== null
  const round = coach?.round || (loading && !timed && warmup.elapsedSec < COACH_ROUND_SECONDS)
  const seconds = round ? Math.max(0, COACH_ROUND_SECONDS - Math.floor(warmup.elapsedSec)) : timed ? Math.ceil(warmup.durationSec - warmup.elapsedSec) : Math.floor(warmup.elapsedSec)
  const expired = timed && seconds === 0
  const paused = warmup.startedAt === null
  const target = drill.mode === 'practice' ? 'first drill' : 'set 1'
  const action = timed && !expired ? `Skip to ${target}` : `Start ${target}`
  const dock = (
    <section className="qt-workout-controls" data-layout="playbook" data-coach-stage={coach?.stage || undefined} data-phase="warmup" aria-label="Warm-up controls">
      {loading || coach?.preparing ? <CoachLead coach={coach} seconds={seconds} /> : (
      <div className="qt-control-top">
        <div className="qt-control-readout">
          <p className="qt-control-caption" role="status">{coach?.stage === 'go' ? 'Go!' : expired ? 'Warm-up timer finished' : paused ? 'Warm-up paused' : timed || coach?.round ? 'Warm-up remaining' : 'Warm-up elapsed'}</p>
          <div className="qt-control-measure"><strong role="timer">{formatClock(seconds)}</strong></div>
        </div>
        {!expired && (
          <button className="qt-control-play" type="button" disabled={disabled} onClick={paused ? guided ? coach.resume : onResume : onPause}>
            <PlayPauseIcon playing={!paused} /> {paused ? 'Resume' : 'Pause'}
          </button>
        )}
      </div>)}
      {timed && <progress className="pb-warmup-progress" value={warmup.elapsedSec} max={warmup.durationSec} aria-hidden="true" />}
      <div className="qt-control-row">
        <button className="qt-control-edge qt-control-quit" type="button" disabled={!onQuit} onClick={onQuit}>
          <Icon name="close" size={19} /><span>Quit</span>
        </button>
        <div className="qt-control-context">
          <small>Up next</small><strong className="pb-rest-drill">{drill.title}</strong>
          <small>{prescriptionLabel(drill)}</small>
        </div>
        <button className="qt-control-edge qt-control-next" type="button" disabled={disabled || loading} onClick={() => { coach?.cancel(); onStart() }}>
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
