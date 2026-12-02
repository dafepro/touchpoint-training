import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import Dialog from './Dialog.jsx'
import '../styles/field-mode.css'
import Icon from './Icon.jsx'
import PlayPauseIcon from './PlayPauseIcon.jsx'
import { Button, formatClock } from './ui.jsx'
import '../styles/playbook-workout.css'

// All work actions share one stable surface. Completing a set records actual
// work; navigating or pausing never grants completion of the target.
export default function PracticeActionDock({
  fieldMode = false,
  previousActual,
  onStandardDisplay,
  drill,
  drillIndex = 0,
  drillCount = 1,
  finalRow,
  cooldownFollows,
  sets = [],
  currentSetIndex = 0,
  phase,
  primaryLabel,
  onPrimary,
  disabled,
  practiceSeconds = 0,
  practicePaused,
  onTogglePracticePause,
  remainingSeconds = 0,
  totalSeconds = 0,
  onPauseRest,
  onResumeRest,
  onAdjustRest,
  onStop,
  onRecordStopped,
  onRecordTarget,
  onUndo,
  onQuit,
  restPaused,
  onReviewUnfinished,
  actualValue,
  onActualChange
}) {
  const [confirmRow, setConfirmRow] = useState(null)
  const panelRef = useRef(null)
  const focusedControl = useRef(null)
  useEffect(() => {
    const previous = focusedControl.current
    const focusWasHere = document.activeElement === document.body || panelRef.current?.contains(document.activeElement)
    if (
      focusWasHere &&
      !document.querySelector('dialog[open]') &&
      previous &&
      (!previous.isConnected || previous.disabled)
    ) {
      panelRef.current
        ?.querySelector(
          '.qt-control-play:not(:disabled), .qt-count-stepper button:not(:disabled), .qt-control-next:not(:disabled)'
        )
        ?.focus({ preventScroll: true })
    }
  }, [drill?.id, phase, currentSetIndex, actualValue])
  const free = drill?.mode === 'practice',
    watch = drill?.mode === 'watch'
  const ready = phase === 'ready',
    working = phase === 'working',
    rest = phase === 'rest',
    review = phase === 'review',
    complete = phase === 'complete'
  const row = sets[currentSetIndex]
  const paused = ready ? row?.status === 'stopped' : rest ? restPaused : free && practicePaused
  const recordingReps = working && drill?.mode === 'reps'
  const counting = recordingReps || review
  const canStart = ready && !watch
  const playAction = canStart
    ? onPrimary
    : rest
      ? restPaused
        ? onResumeRest
        : onPauseRest
      : working && free
        ? onTogglePracticePause
        : working && drill?.mode === 'time'
          ? onStop
          : null
  const playLabel = canStart
    ? paused
      ? free
        ? 'Resume drill'
        : 'Resume set'
      : primaryLabel || (free ? 'Start drill' : 'Start set')
    : rest
      ? restPaused
        ? 'Resume rest'
        : 'Pause rest'
      : free
        ? practicePaused
          ? 'Resume practice timer'
          : 'Pause practice timer'
        : 'Pause set'
  const lastDrill = drillIndex + 1 >= drillCount
  const lastSet = currentSetIndex >= Math.max(0, sets.length - 1)
  const finishesPractice = finalRow ?? (lastDrill && lastSet)
  const workForwardLabel = free || lastSet ? (cooldownFollows ? 'Finish drill' : finishesPractice ? 'Finish practice' : 'Next drill') : 'Finish set'
  const recordPausedTime = ready && paused && drill?.mode === 'time'
  const partialReps = recordingReps && Number(actualValue) < drill.reps
  const partialTime = drill?.mode === 'time' && (
    (working && remainingSeconds > 0) || (recordPausedTime && row.actual < drill.durationSec)
  )
  const early = partialReps || partialTime
  const normalForwardLabel = complete
    ? 'Finish practice'
    : rest
      ? primaryLabel || 'End rest'
      : review
        ? 'Confirm time'
        : watch
          ? 'Mark reviewed'
          : workForwardLabel
  const canLogTarget = recordingReps && String(actualValue) === '0' && !!onRecordTarget
  let nextLabel = early ? 'End set early' : normalForwardLabel
  if (canLogTarget || (partialReps && Number(actualValue) > 0)) {
    const reps = canLogTarget ? drill.reps : Number(actualValue)
    nextLabel = `Log ${reps} ${reps === 1 ? 'rep' : 'reps'}`
  }
  const forwardAction = recordPausedTime ? onRecordStopped : onPrimary
  const nextEnabled = (!canStart || recordPausedTime) && !!forwardAction && !disabled
  const requestForward = async () => {
    if (!early) return forwardAction()
    if (partialTime && working) {
      // Freeze actual work before asking. Time spent reading the sheet is rest.
      const result = await onStop?.()
      const session = result?.activeSession
      if (session?.currentRowId !== row?.id || session?.phase !== 'ready') return
    }
    setConfirmRow(row.id)
  }
  const canConfirm = confirmRow !== null && confirmRow === row?.id && (partialReps || recordPausedTime)
  useEffect(() => {
    setConfirmRow(null)
  }, [row?.id])
  const amount = recordPausedTime ? formatClock(Math.floor(row.actual || 0)) : Number(actualValue || 0)
  const recordedAmount = recordPausedTime ? amount : `${amount} ${amount === 1 ? 'rep' : 'reps'}`
  const clockProgress = totalSeconds > 0 && (rest || working) ? remainingSeconds / totalSeconds : 0
  const progress = recordingReps ? Number(actualValue) / drill.reps : clockProgress
  const seconds = rest
    ? Math.ceil(remainingSeconds)
    : free
      ? Math.floor(practiceSeconds)
      : working
        ? Math.ceil(remainingSeconds)
        : Math.max(0, (drill?.durationSec || 0) - (row?.actual || 0))
  const caption = complete
    ? 'Practice recorded'
    : rest
      ? restPaused
        ? 'Rest paused'
        : 'Rest time left'
      : watch
        ? 'Video review'
        : review
          ? 'Confirm time worked'
          : free
            ? working
              ? practicePaused
                ? 'Elapsed · paused'
                : 'Time practiced'
              : 'Elapsed · ready'
            : counting
              ? 'Repetitions completed'
              : paused
                ? 'Time left · paused'
                : 'Time left'
  const context = complete
    ? 'Ready to save'
    : free || watch
      ? `Drill ${drillIndex + 1} / ${drillCount}`
      : `${working ? 'WORK' : paused ? 'PAUSED' : 'READY'} · SET ${row?.setNumber || currentSetIndex + 1} / ${drill?.sets || 1}`
  const changeCount = (delta) =>
    onActualChange?.(String(Math.min(review ? 86400 : 10000, Math.max(0, Number(actualValue || 0) + delta))), delta)
  const panel = (
    <section
      ref={panelRef}
      onFocusCapture={(event) => {
        focusedControl.current = event.target
      }}
      className="qt-workout-controls"
      data-layout="playbook"
      data-field={fieldMode || undefined}
      data-athletic={(!watch && !rest && !complete) || undefined}
      data-phase={phase}
      data-reps={recordingReps || undefined}
      data-target-met={(recordingReps && Number(actualValue) >= drill.reps) || undefined}
      aria-label="Practice controls"
    >
      {fieldMode && (
        <div className="pb-field-banner">
          <p className="pb-field-phase" key={`${phase}-${paused}`}>
            {review
              ? 'CHECK & RECORD'
              : rest
                ? paused
                  ? 'REST PAUSED'
                  : 'REST'
                : working
                  ? paused
                    ? 'PAUSED'
                    : 'WORK'
                  : complete
                    ? 'RECORDED'
                    : paused
                      ? 'PAUSED'
                      : 'READY'}
          </p>
          <button type="button" onClick={onStandardDisplay}>Standard display</button>
        </div>
      )}
      <div className="qt-control-top">
        <div className="qt-control-readout">
          <div className="qt-readout-heading">
            <p className="qt-control-caption" key={`${phase}-${paused}`}>
              {fieldMode ? caption.replace(/ · (paused|ready)$/, '').replace('Rest paused', 'Rest time left') : caption}
            </p>
            {!watch && !rest && !complete && !review && previousActual != null && (
              <small className="qt-last-practice">Last practice · {drill.mode === 'reps'
                ? `${previousActual} ${previousActual === 1 ? 'rep' : 'reps'}`
                : formatClock(Math.floor(previousActual))}</small>
            )}
          </div>
          {counting ? (
            <div className="qt-count-stepper">
              <button
                type="button"
                onClick={() => changeCount(-1)}
                disabled={!onActualChange || Number(actualValue) <= 0}
                aria-label={review ? 'Subtract one second' : 'Subtract one repetition'}
              >
                −
              </button>
              <label>
                <input
                  type="number"
                  min="0"
                  max={review ? 86400 : 10000}
                  inputMode="numeric"
                  aria-label={review ? 'Seconds actually completed' : 'Repetitions completed'}
                  value={actualValue ?? ''}
                  onChange={(event) => onActualChange?.(event.target.value)}
                  readOnly={!onActualChange}
                />
                <span>{review ? 'seconds' : `of ${drill.reps} reps`}</span>
              </label>
              <button
                type="button"
                className={review ? undefined : 'qt-add-rep'}
                onClick={() => changeCount(1)}
                disabled={!onActualChange || Number(actualValue) >= (review ? 86400 : 10000)}
                aria-label={review ? 'Add one second' : 'Add one repetition'}
              >
                {review ? '+' : '+1 rep'}
              </button>
            </div>
          ) : (
            <div className="qt-control-measure">
              {complete ? (
                <Icon name="check" size={32} />
              ) : watch && !rest ? (
                <Icon name="video" size={32} />
              ) : drill?.mode === 'reps' && !rest ? (
                <strong>
                  {drill.reps}
                  <small> reps</small>
                </strong>
              ) : (
                <strong
                  role="timer"
                  aria-label={rest ? 'Rest time remaining' : free ? 'Time practiced' : 'Work time remaining'}
                >
                  {formatClock(seconds)}
                </strong>
              )}
            </div>
          )}
        </div>
        {!counting && !complete && (!watch || rest) && (
          <button
            className="qt-control-play"
            type="button"
            aria-label={playLabel}
            onClick={playAction}
            disabled={!playAction || (canStart && disabled)}
          >
            <PlayPauseIcon playing={!!playAction && !canStart && !paused} />
            <span>{canStart ? playLabel : paused ? 'Resume' : 'Pause'}</span>
          </button>
        )}
      </div>
      <div className="qt-control-row">
        <button
          className="qt-control-edge qt-control-quit"
          type="button"
          onClick={onQuit}
          disabled={!onQuit}
          aria-label="Quit practice"
        >
          <Icon name="close" size={19} />
          <span>Quit</span>
        </button>
        {canLogTarget ? (
          <button className="qt-control-context pb-zero-option" type="button" disabled={disabled}
            aria-label="End set early" onClick={() => setConfirmRow(row.id)}>
            <strong>{context}</strong><small>End set early</small>
            {row?.side && <small>{row.side === 'left' ? 'Left foot' : 'Right foot'}</small>}
          </button>
        ) : <div className="qt-control-context">
          {rest ? (
            <>
              <small>Up next{!free && !watch && ` · Set ${row?.setNumber || 1} of ${drill?.sets || 1}`}</small>
              <strong className="pb-rest-drill">{drill?.title}</strong>
            </>
          ) : <strong key={`${phase}-${currentSetIndex}`}>{context}</strong>}
          {row?.side && <small>{row.side === 'left' ? 'Left foot' : 'Right foot'}</small>}
        </div>}
        <button
          className="qt-control-edge qt-control-next"
          type="button"
          onClick={canLogTarget ? onRecordTarget : requestForward}
          disabled={!nextEnabled}
          aria-label={nextLabel}
          data-log-target={canLogTarget || undefined}
          data-partial={(early && !canLogTarget) || undefined}
        >
          <Icon name={early && !canLogTarget ? 'stop' : 'forward'} size={20} />
          <span>{nextLabel}</span>
        </button>
      </div>
      {(rest || review || onUndo) && (
        <div className="qt-control-extras">
          {rest ? (
            <>
              <button
                type="button"
                onClick={() => onAdjustRest?.(-15)}
                disabled={!onAdjustRest}
                aria-label="Reduce rest by 15 seconds"
              >
                −15s rest
              </button>
              {onUndo && (
                <button type="button" onClick={onUndo}>
                  Undo set
                </button>
              )}
              <button
                type="button"
                onClick={() => onAdjustRest?.(15)}
                disabled={!onAdjustRest}
                aria-label="Add 15 seconds of rest"
              >
                +15s rest
              </button>
            </>
          ) : review ? (
            <button type="button" onClick={onReviewUnfinished} disabled={!onReviewUnfinished}>
              Keep unfinished
            </button>
          ) : (
            <button type="button" onClick={onUndo}>
              <Icon name="undo" size={14} />
              Undo last {free ? 'drill' : 'set'}
            </button>
          )}
        </div>
      )}
      {canConfirm && (
        <Dialog
          title="End this set early?"
          onClose={() => setConfirmRow(null)}
          actions={(close) => (
            <>
              <Button variant="secondary" onClick={close}>
                {recordPausedTime ? 'Keep paused' : 'Keep practicing'}
              </Button>
              <Button
                disabled={!nextEnabled}
                onClick={() => {
                  setConfirmRow(null)
                  forwardAction()
                }}
              >
                Record {recordedAmount}
              </Button>
            </>
          )}
        >
          <p>{drill.title} · Set {row.setNumber || currentSetIndex + 1}</p>
          <p><strong>{amount} of {recordPausedTime ? formatClock(drill.durationSec) : `${drill.reps} reps`}</strong> completed.
            {cooldownFollows ? ' Cooldown is next.' : finishesPractice ? ' Recording this set finishes your practice.' : ''}</p>
        </Dialog>
      )}
      <div className="qt-control-progress" aria-hidden="true">
        <i
          style={{
            transform: `scaleX(${Math.max(0, Math.min(1, progress || 0))})`
          }}
        />
      </div>
    </section>
  )
  return typeof document === 'undefined' ? panel : createPortal(panel, document.body)
}
