import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import Dialog from './Dialog.jsx'
import { COACH_ROUND_SECONDS } from '../domain/session.js'
import AudioCoach, { CoachLead } from './AudioCoach.jsx'
import '../styles/field-mode.css'
import Icon from './Icon.jsx'
import PlayPauseIcon from './PlayPauseIcon.jsx'
import { Button, formatClock } from './ui.jsx'
import '../styles/playbook-workout.css'

const afterRecording = { rest: 'rest', cooldown: 'cool down', finish: 'finish', 'next-set': 'continue', 'next-drill': 'continue' }

// All work actions share one stable surface. Completing a set records actual
// work; navigating or pausing never grants completion of the target.
export default function PracticeActionDock({
  standaloneDrill = false,
  handsFree,
  fieldMode = false,
  previousActual,
  onStandardDisplay,
  drill,
  drillIndex = 0,
  drillCount = 1,
  finalRow,
  cooldownFollows,
  recordDestination,
  observedExpiry = false,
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
  const guided = handsFree?.status === 'on'
  const loading = handsFree?.status === 'loading' && (ready || working) && (free || drill?.mode === 'time')
  const preparing = loading || (guided && handsFree.preparing)
  const round = free && (handsFree?.round || (loading && practiceSeconds < COACH_ROUND_SECONDS)) && !rest
  const recordingReps = working && drill?.mode === 'reps'
  const checkTime = review && !observedExpiry
  const counting = recordingReps || checkTime
  const countLimit = checkTime ? 86400 : 10000
  const count = Number(actualValue)
  const validCount = actualValue != null && String(actualValue).trim() !== '' && Number.isInteger(count) &&
    count >= 0 && count <= countLimit
  const canStart = ready && !watch
  const guidedResume = guided && !rest && (canStart || (free && practicePaused))
  const playAction = guidedResume ? handsFree.resume : canStart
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
  const playLabel = guidedResume ? (free ? 'Resume drill timer' : 'Resume set') : canStart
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
          ? (standaloneDrill ? 'Resume drill timer' : 'Resume practice timer')
          : (standaloneDrill ? 'Pause drill timer' : 'Pause practice timer')
        : 'Pause set'
  const lastDrill = drillIndex + 1 >= drillCount
  const lastSet = currentSetIndex >= Math.max(0, sets.length - 1)
  const finishesPractice = finalRow ?? (lastDrill && lastSet)
  const finishLabel = standaloneDrill ? 'Finish drill' : 'Finish practice'
  const workForwardLabel = free || lastSet ? (cooldownFollows ? 'Finish drill' : finishesPractice ? finishLabel : 'Next drill') : 'Finish set'
  const recordPausedTime = ready && paused && drill?.mode === 'time'
  const partialTime = drill?.mode === 'time' && (
    (working && remainingSeconds > 0) || (recordPausedTime && row.actual < drill.durationSec)
  )
  const recordingTime = drill?.mode === 'time' && (working || recordPausedTime || review)
  const recording = recordingReps || recordingTime
  const destination = recordDestination ?? (cooldownFollows ? 'cooldown' : finishesPractice ? 'finish' : drill?.restSec > 0 ? 'rest' : 'next-set')
  const afterLog = afterRecording[destination]
  const setSeconds = row?.target ?? drill?.durationSec ?? 0
  const elapsedSeconds = recordPausedTime ? row.actual : Math.max(0, setSeconds - remainingSeconds)
  const logValue = counting ? count : observedExpiry ? setSeconds : Math.floor(elapsedSeconds)
  const logUnit = recordingReps ? (logValue === 1 ? 'rep' : 'reps') : 'sec'
  const missingAmount = counting && !validCount
  const logAmount = missingAmount ? (recordingReps ? 'Log reps' : 'Log seconds') : `Log ${logValue} ${logUnit}`
  const normalForwardLabel = guided && rest ? 'Skip rest' : complete
    ? finishLabel
    : rest
      ? primaryLabel || 'End rest'
      : watch
          ? 'Mark reviewed'
          : workForwardLabel
  const repDone = guided && recordingReps && !missingAmount
  const nextLabel = repDone ? `Done · ${logValue} ${logUnit}` : recording ? (missingAmount ? logAmount : `${logAmount} & ${afterLog}`) : normalForwardLabel
  const forwardAction = recordPausedTime ? onRecordStopped : onPrimary
  const nextEnabled = (!canStart || recordPausedTime) && !!forwardAction && !disabled && !missingAmount
  const requestForward = async () => {
    if (!partialTime) return forwardAction()
    if (working) {
      // Freeze actual work before asking. Time spent reading the sheet is rest.
      const result = await onStop?.()
      const session = result?.activeSession
      if (session?.currentRowId !== row?.id || session?.phase !== 'ready') return
      const stopped = session.rows.find(item => item.id === row.id)
      if (stopped?.status !== 'stopped' || stopped.actual >= setSeconds) return
    }
    setConfirmRow(row.id)
  }
  const canConfirm = confirmRow !== null && confirmRow === row?.id && recordPausedTime && partialTime
  useEffect(() => {
    setConfirmRow(null)
  }, [row?.id])
  const stoppedTime = recordPausedTime ? formatClock(Math.floor(row.actual || 0)) : null
  const clockProgress = totalSeconds > 0 && (rest || working) ? remainingSeconds / totalSeconds : 0
  const seconds = round ? Math.max(0, COACH_ROUND_SECONDS - Math.floor(practiceSeconds)) : rest
    ? Math.ceil(remainingSeconds)
    : free
      ? Math.floor(practiceSeconds)
      : working
        ? Math.ceil(remainingSeconds)
        : Math.max(0, (drill?.durationSec || 0) - (row?.actual || 0))
  const auto = (guided || loading) && !review && !rest && !watch && !recordingReps &&
    (preparing || complete || (free ? round && !paused : !recordPausedTime || !row.actual))
  const showGo = handsFree?.stage === 'go' && working
  const caption = showGo ? 'Go!' : guided && recordingReps ? 'Count your reps' : round ? (practicePaused ? 'Time left · paused' : 'Time left') : complete
    ? (standaloneDrill ? 'Drill recorded' : 'Practice recorded')
    : rest
      ? restPaused
        ? 'Rest paused'
        : 'Rest time left'
      : watch
        ? 'Video review'
        : review
          ? observedExpiry ? 'Timer finished' : 'Seconds to record'
          : free
            ? working
              ? practicePaused
                ? 'Elapsed · paused'
                : 'Time practiced'
              : 'Elapsed · ready'
            : counting
              ? 'Reps to record'
              : paused
                ? 'Time left · paused'
                : 'Time left'
  const context = loading ? 'Timer stopped' : preparing ? `Set ${row?.setNumber || 1} · Starts on Go` : complete
    ? 'Ready to save'
    : free || watch
      ? (standaloneDrill ? (watch ? 'Video review' : 'Self-paced') : `Drill ${drillIndex + 1} / ${drillCount}`)
      : `${review ? '' : working ? 'WORK · ' : paused ? 'PAUSED · ' : 'READY · '}SET ${row?.setNumber || currentSetIndex + 1} / ${drill?.sets || 1}`
  const changeCount = (delta) =>
    onActualChange?.(String(Math.min(countLimit, Math.max(0, count + delta))), delta)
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
      data-coach-stage={handsFree?.stage || undefined}
      data-reps={recordingReps || undefined}
      data-recording={(!auto && recording) || undefined}
      aria-label={standaloneDrill ? 'Drill controls' : 'Practice controls'}
    >
      {fieldMode && (
        <div className="pb-field-banner">
          <p className="pb-field-phase" key={`${phase}-${paused}`}>
            {review
              ? observedExpiry ? 'TIME UP' : 'CHECK & RECORD'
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
      {preparing ? <CoachLead coach={handsFree} seconds={seconds} /> : (
      <div className="qt-control-top">
        <div className="qt-control-readout">
          <div className="qt-readout-heading">
            <p className="qt-control-caption" key={`${phase}-${paused}`}>
              {fieldMode ? caption.replace(/ · (paused|ready)$/, '').replace('Rest paused', 'Rest time left') : caption}
            </p>
            {!watch && !rest && !complete && !review && previousActual != null && (
              <small className="qt-last-practice">{standaloneDrill ? 'Last time' : 'Last practice'} · {drill.mode === 'reps'
                ? `${previousActual} ${previousActual === 1 ? 'rep' : 'reps'}`
                : formatClock(Math.floor(previousActual))}</small>
            )}
          </div>
          {counting ? (
            <div className="qt-count-stepper">
              <button
                type="button"
                onClick={() => changeCount(-1)}
                disabled={!onActualChange || !validCount || count <= 0}
                aria-label={review ? 'Subtract one second' : 'Subtract one repetition'}
              >
                −
              </button>
              <label>
                <input
                  type="number"
                  min="0"
                  max={countLimit}
                  inputMode="numeric"
                  aria-label={review ? 'Seconds actually completed' : 'Reps to record'}
                  aria-invalid={!validCount || undefined}
                  value={actualValue ?? ''}
                  onChange={(event) => onActualChange?.(event.target.value)}
                  readOnly={!onActualChange}
                />
                <span>{review ? 'seconds' : `Target ${drill.reps}`}</span>
              </label>
              <button
                type="button"
                onClick={() => changeCount(1)}
                disabled={!onActualChange || !validCount || count >= countLimit}
                aria-label={review ? 'Add one second' : 'Add one repetition'}
              >
                +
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
                  role={observedExpiry && review ? undefined : 'timer'}
                  aria-label={observedExpiry && review ? undefined : rest ? 'Rest time remaining' : free && !round ? 'Time practiced' : 'Work time remaining'}
                >
                  {formatClock(observedExpiry && review ? setSeconds : seconds)}
                </strong>
              )}
            </div>
          )}
        </div>
        {!counting && !review && !complete && (!watch || rest) && (
          <button
            className="qt-control-play"
            type="button"
            aria-label={playLabel}
            onClick={playAction}
            disabled={!playAction || (canStart && disabled) || handsFree?.status === 'loading'}
          >
            <PlayPauseIcon playing={!!playAction && !canStart && !paused} />
            <span>{canStart ? playLabel : paused ? 'Resume' : 'Pause'}</span>
          </button>
        )}
      </div>)}
      <div className="qt-control-row" data-automatic={auto || undefined}>
        <button
          className="qt-control-edge qt-control-quit"
          type="button"
          onClick={onQuit}
          disabled={!onQuit}
          aria-label={standaloneDrill ? 'Quit drill' : 'Quit practice'}
        >
          <Icon name="close" size={19} />
          <span>Quit</span>
        </button>
        <div className="qt-control-context">
          {rest ? (
            <>
              <small>Up next{!free && !watch && ` · Set ${row?.setNumber || 1} of ${drill?.sets || 1}`}</small>
              <strong className="pb-rest-drill">{drill?.title}</strong>
            </>
          ) : <strong key={`${phase}-${currentSetIndex}`}>{context}</strong>}
          {row?.side && <small>{row.side === 'left' ? 'Left foot' : 'Right foot'}</small>}
        </div>
        {!auto && <button
          className="qt-control-edge qt-control-next"
          type="button"
          onClick={requestForward}
          disabled={!nextEnabled}
          aria-label={nextLabel}
          data-partial={partialTime || undefined}
        >
          <Icon name={recording ? 'check' : 'forward'} size={20} />
          {recording && !repDone ? (
            <span className="qt-log-label"><b>{logAmount}</b>{!missingAmount && <> <small>&amp; {afterLog}</small></>}</span>
          ) : <span>{nextLabel}</span>}
        </button>}
      </div>
      <AudioCoach coach={handsFree} timed={drill?.mode === 'time' && !complete && !review} />
      {(rest || checkTime || onUndo) && (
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
          ) : checkTime ? (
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
                Keep paused
              </Button>
              <Button
                disabled={!nextEnabled}
                onClick={() => {
                  setConfirmRow(null)
                  forwardAction()
                }}
              >
                {nextLabel}
              </Button>
            </>
          )}
        >
          <p>{drill.title} · Set {row.setNumber || currentSetIndex + 1}</p>
          <p><strong>{stoppedTime} of {formatClock(drill.durationSec)}</strong> completed.</p>
        </Dialog>
      )}
      {!recordingReps && (
        <div className="qt-control-progress" aria-hidden="true">
          <i style={{ transform: `scaleX(${Math.max(0, Math.min(1, clockProgress || 0))})` }} />
        </div>
      )}
    </section>
  )
  return typeof document === 'undefined' ? panel : createPortal(panel, document.body)
}
