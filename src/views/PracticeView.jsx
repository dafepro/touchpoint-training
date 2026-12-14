import { isYouTubeMedia } from '../domain/demonstration.js'
import { hasDemonstration } from '../domain/drill-library.js'
import { movementSequence } from '../domain/movement-sequence.js'
import { useEffect, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import useHandsFreeSets from '../controllers/useHandsFreeSets.js'
import Icon from '../components/Icon.jsx'
import DrillDemonstration from '../components/DrillDemonstration.jsx'
import MovementFrame from '../components/MovementFrame.jsx'
import { prescribedCooldown } from '../domain/practice-timing.js'
import PracticeCooldown from '../components/PracticeCooldown.jsx'
import PracticeWarmup from '../components/PracticeWarmup.jsx'
import PracticeDrillPicker from '../components/PracticeDrillPicker.jsx'
import PracticeActionDock from '../components/PracticeActionDock.jsx'
import { ActiveDrillBrief } from '../components/CoachingBrief.jsx'
import FieldControls from '../components/FieldControls.jsx'
import Dialog from '../components/Dialog.jsx'
import Reveal from '../components/Reveal.jsx'
import SessionRecap from '../components/SessionRecap.jsx'
import {
  Badge,
  Button,
  EmptyState,
  Notice,
  prescriptionLabel,
  isVideoReview,
  isSelfPacedPractice
} from '../components/ui.jsx'

export default function PracticeView({
  sessionId,
  finishing = false,
  standaloneDrill = false,
  setHandsFreeSession,
  onInterruptHandsFree,
  onCoachAdvance,
  audioLaunch,
  handsFreeAvailable = false,
  modalOpen = false,
  previousActual,
  cooldown,
  onStartCooldown,
  onPauseCooldown,
  warmup,
  handledWarmupCue,
  onPauseWarmup,
  onResumeWarmup,
  assignment,
  drill,
  drillIndex = 0,
  drillCount,
  sessionRows = [],
  nextDrill,
  finalRow,
  observedExpiry = false,
  recordDestination,
  onSelectDrill,
  onReviewDrill,
  sets = [],
  currentSetIndex = 0,
  phase = 'ready',
  practiceSeconds = 0,
  practicePaused = false,
  onTogglePracticePause,
  remainingSeconds = 0,
  totalSeconds = 0,
  restPaused = false,
  primaryLabel,
  onPrimary,
  onPauseRest,
  onResumeRest,
  onAdjustRest,
  onStop,
  onRecordStopped,
  onUndo,
  onFinish,
  onBack,
  onReviewUnfinished,
  actualValue,
  onActualChange,
  onMediaError,
  sample = false,
  saved = false,
  finishedSession,
  sharing,
  onHistory,
  complete = false,
  completedCount = 0,
  totalCount = 0,
  saveError,
  disabled = false
}) {
  const reviewOnly = isVideoReview(assignment)
  const selfPaced = isSelfPacedPractice(assignment)
  const freeDrill = drill?.mode === 'practice'
  const demoKey = `${assignment?.id}:${assignment?.revision}:${drill?.id}`
  const demoVideo = useRef(null)
  const firstPose = useMemo(() => movementSequence(drill)[0]?.pose, [drill])
  const hosted = !!drill && hasDemonstration(drill) && !isYouTubeMedia(drill.media)
  const showMovement = !!firstPose || (!!drill && hasDemonstration(drill))
  const count = drillCount || assignment?.drills?.length || 1
  const [help, setHelp] = useState(null)
  const [fieldMode, setFieldMode] = useState(false)
  const [setsOpen, setSetsOpen] = useState(false)
  const showDemo = help?.key === demoKey && help.type === 'demo'
  const showGuide = help?.key === demoKey && help.type === 'guide'
  useEffect(() => {
    setHelp(null)
    setSetsOpen(false)
    window.scrollTo({ top: 0, behavior: 'instant' })
  }, [demoKey])
  const rest = phase === 'rest'
  const working = phase === 'working'
  const review = phase === 'review'
  const paused = (working && freeDrill && practicePaused) ||
    (phase === 'ready' && sets[currentSetIndex]?.status === 'stopped')
  const interval = warmup || cooldown
  const intervalPaused = interval?.startedAt === null && (!cooldown || cooldown.begun)
  const coachPaused = interval ? intervalPaused : rest ? restPaused : paused
  const coachSeconds = interval
    ? interval.durationSec == null || (cooldown && !cooldown.begun)
      ? null : Math.max(0, Math.ceil(interval.durationSec - interval.elapsedSec))
    : rest || (working && drill?.mode === 'time') ? Math.ceil(remainingSeconds) : null
  const coachAvailable = handsFreeAvailable && !!setHandsFreeSession && !reviewOnly
  const handsFree = useHandsFreeSets({
    sessionId, audioLaunch, setHandsFreeSession, interrupt: onInterruptHandsFree, phase: saved ? 'complete' : phase,
    available: coachAvailable, blocked: modalOpen || showDemo || showGuide,
    paused: coachPaused, seconds: coachSeconds, row: sets[currentSetIndex], drill, advance: onCoachAdvance,
    practiceSeconds, totalSeconds, warmup, cooldown, handledWarmupCue, assignment, sessionRows, standaloneDrill, drillIndex,
    drillCount: count, finalRow, saved, saveError, finishing,
    completedCount: saved ? completedCount : sessionRows.filter(row => row.status === 'done').length,
    totalCount: saved ? totalCount : sessionRows.length
  })
  const coach = coachAvailable && drill?.mode !== 'watch' ? handsFree : null
  const pauseForHelp = () => {
    handsFree.cancel()
    if (phase === 'cooldown' && cooldown?.startedAt != null) onPauseCooldown?.()
    else if (phase === 'warmup' && warmup?.startedAt != null) onPauseWarmup?.()
    else if (phase === 'working' && drill?.mode === 'time') onStop?.()
    else if (phase === 'working' && freeDrill && !practicePaused) onTogglePracticePause?.()
    else if (phase === 'rest' && !restPaused) onPauseRest?.()
  }
  // A work countdown may finish on the same tick that help opens. If it
  // advances to rest, that new clock must stay paused behind the video too.
  useEffect(() => {
    if (showDemo || showGuide) pauseForHelp()
  }, [showDemo, showGuide, phase, practicePaused, restPaused])
  const openDemo = event => {
    // Safari touch activation leaves focus on the previous input. Give the
    // dialog its actual return target before it opens.
    event.currentTarget.focus({ preventScroll: true })
    pauseForHelp()
    flushSync(() => setHelp({ key: demoKey, type: 'demo' }))
    demoVideo.current?.play()?.catch(() => {})
  }
  const leaveDrill = () => {
    pauseForHelp()
    onBack?.()
  }
  if (saved)
    return (
      <section className="qt-completion qt-completion--recap qt-view">
        <p className="qt-eyebrow">{assignment?.title}</p>
        <h1>
          {saveError
            ? 'Session needs saving'
            : reviewOnly
              ? complete
                ? (standaloneDrill ? 'Video reviewed' : 'Videos reviewed')
                : 'Review saved'
              : complete
                ? (standaloneDrill ? 'Drill complete' : 'Practice complete')
                : (standaloneDrill ? 'Drill saved' : 'Session saved')}
        </h1>
        <p>
          {saveError
            ? 'Your work is still in memory. Retry saving or export a backup before closing this tab.'
            : reviewOnly
              ? 'Your video review is saved. No athletic work was recorded.'
              : complete
                ? ''
                : standaloneDrill ? 'Resume this drill from History.' : 'Resume this session from History.'}
        </p>
        <SessionRecap
          session={finishedSession}
          standaloneDrill={standaloneDrill}
          completed={completedCount}
          total={totalCount}
          label={
            reviewOnly
              ? completedCount === 1
                ? 'video reviewed'
                : 'videos reviewed'
              : selfPaced
                ? completedCount === 1
                  ? 'drill practiced'
                  : 'drills practiced'
                : completedCount === 1
                  ? 'set recorded'
                  : 'sets recorded'
          }
        />
        <p className="qt-fine-print">{saveError ? 'Not saved yet.' : 'Saved on this device.'}</p>
        {sharing}
        <div className="qt-recap-actions">
          {standaloneDrill && (
            <Button icon="forward" onClick={onBack}>
              {saveError ? 'Back to drills' : 'Try another drill'}
            </Button>
          )}
          {onHistory && !saveError && (
            <Button variant={standaloneDrill ? 'text' : 'primary'} icon="history" onClick={onHistory}>
              View history
            </Button>
          )}
          {!standaloneDrill && (
            <Button variant={onHistory && !saveError ? 'text' : 'primary'} icon="home" onClick={onBack}>
              Back to practice
            </Button>
          )}
        </div>
      </section>
    )
  const fieldControls = (
    <FieldControls
      large={fieldMode}
      onLarge={interval ? undefined : setFieldMode}
      onOpen={handsFree.status === 'loading' ? handsFree.toggle : handsFree.status === 'on' ? pauseForHelp : undefined}
      spoken={handsFree.status === 'on'}
      coach={coach}
      phase={phase}
      paused={coachPaused}
      seconds={coachSeconds || 0}
      countdown={coachSeconds != null}
      identity={`${drill?.id}:${currentSetIndex}`}
      active={phase !== 'complete' && !disabled}
    />
  )
  if (phase === 'cooldown' && cooldown)
    return (
      <PracticeCooldown coach={coach} fieldControls={fieldControls} practice={assignment} cooldown={cooldown} disabled={disabled || !onPrimary}
        onStart={onStartCooldown} onPause={onPauseCooldown} onSave={onPrimary} onBack={leaveDrill} onQuit={onFinish} onUndo={onUndo} />
    )
  if (!drill)
    return (
      <EmptyState title="No active practice" action="Back to practice" onAction={onBack}>
        Open your assignment to begin a practice.
      </EmptyState>
    )
  if (phase === 'warmup' && warmup)
    return (
      <PracticeWarmup coach={coach} fieldControls={fieldControls} practice={assignment} drill={drill} warmup={warmup} disabled={disabled}
        onPause={onPauseWarmup} onResume={onResumeWarmup} onStart={onPrimary} onQuit={onFinish}
        onBack={leaveDrill}
      />
    )
  return (
    <div
      className={`qt-view qt-practice qt-practice--${rest ? 'rest' : phase}${reviewOnly ? ' qt-practice--video-review' : ''}`}
    >
      <header className="qt-practice-header">
        <button
          type="button"
          className="qt-practice-back"
          onClick={leaveDrill}
          aria-label={standaloneDrill ? 'Back to drills, keeping your progress' : 'Back to practice, keeping your progress'}
        >
          <Icon name="back" />
          <span>{standaloneDrill ? 'Drills' : assignment?.title || 'Practice'}</span>
        </button>
        {assignment?.drills.length > 1 && (
          <PracticeDrillPicker
            drills={assignment.drills}
            drillIndex={drillIndex}
            rows={sessionRows}
            onOpen={() => { if (working || handsFree.status === 'on') pauseForHelp() }}
            onSelect={onSelectDrill}
            onReview={onReviewDrill && ((item, index) => {
              pauseForHelp()
              onReviewDrill(item, index)
            })}
          />
        )}
        {drill.mode !== 'watch' && fieldControls}
      </header>
      <article className="qt-drill-card">
        <div className="pb-drill-topline">
          <div className="qt-drill-heading">
            <h1>{drill.title}</h1>
          </div>
          {showMovement && (
            <button
              className="pb-demo-compact"
              type="button"
              aria-label={hosted ? 'Watch demonstration' : 'Show movement'}
              aria-haspopup="dialog"
              aria-expanded={showDemo}
              onClick={openDemo}
            >
              <span className="qt-demo-thumb" aria-hidden="true">
                {hosted ? (
                  <video
                    src={`${drill.media.path}#t=0.1`}
                    muted
                    playsInline
                    preload="metadata"
                    tabIndex="-1"
                    aria-hidden="true"
                  />
                ) : firstPose ? <MovementFrame pose={firstPose} /> : <Icon name="clipboard" size={24} />}
                <span>
                  <Icon name={hosted ? 'play' : 'expand'} size={16} />
                </span>
              </span>
              <span>{hosted ? 'Watch demo' : 'Show movement'}</span>
            </button>
          )}
        </div>
        <div className="qt-work-target" aria-label={standaloneDrill ? 'Drill targets' : 'Practice targets'}>
          <strong>
            {freeDrill ? 'Self-paced' : drill.mode === 'watch' ? 'Video review' : prescriptionLabel(drill)}
          </strong>
          {!rest && !freeDrill && drill.mode !== 'watch' && drill.restSec != null && <span>{drill.restSec}s rest</span>}
          {freeDrill && handsFree.round && !rest && <span>1 min round</span>}
          {sets[currentSetIndex]?.side && (
            <span className="qt-current-foot">
              {sets[currentSetIndex].side === 'left' ? 'Left foot' : 'Right foot'}
            </span>
          )}
          <Badge tone={rest ? 'rest' : working ? 'active' : 'neutral'}>
            {handsFree.preparing ? 'Get ready' : rest
              ? restPaused
                ? 'Rest paused'
                : 'Rest'
              : paused
                ? 'Paused'
                : working
                  ? 'Practicing'
                  : review
                    ? observedExpiry ? 'Timer finished' : 'Check time'
                    : phase === 'complete'
                      ? 'Complete'
                      : 'Ready'}
          </Badge>
        </div>
        <ActiveDrillBrief
          key={demoKey}
          drill={drill}
          practiceNote={assignment?.note}
          handledWarmupCue={drillIndex === 0 ? handledWarmupCue : undefined}
          showCue={!rest && !review}
          open={showGuide}
          onOpen={() => { pauseForHelp(); setHelp({ key: demoKey, type: 'guide' }) }}
          onClose={() => setHelp(null)}
        />
        {showDemo && (
          <Dialog title={drill.title} className="qt-video-dialog pb-demo-dialog" onClose={() => setHelp(null)}>
            <DrillDemonstration
              playerRef={demoVideo}
              drill={drill}
              media={drill.media}
              title={drill.title}
              autoPlay
              sample={sample}
              onPlaybackError={onMediaError}
            />
            {(freeDrill || drill.mode === 'time' || rest) && (
              <p className="pb-demo-paused-note">Work is paused. Close when you’re ready to resume.</p>
            )}
          </Dialog>
        )}
        {saveError && (
          <Notice tone="error" title="Progress could not be saved">
            {saveError}
          </Notice>
        )}
        <section
          className={`qt-set-panel${freeDrill || drill.mode === 'watch' ? ' qt-set-panel--simple' : ''}`}
          aria-label={reviewOnly ? 'Video review' : freeDrill ? 'Current drill' : 'Current set'}
        >
          {review && !observedExpiry && (
            <div className="qt-review">
              <h2>Confirm your time</h2>
              <p>
                The timer was interrupted. Enter the seconds you worked.
              </p>
            </div>
          )}
          {sets.length > 1 && (
            <div className="qt-set-details">
              <button
                type="button"
                className="qt-set-disclosure"
                aria-expanded={setsOpen}
                aria-controls="current-set-details"
                onClick={() => setSetsOpen((value) => !value)}
              >
                <span>
                  Set progress · {sets.filter((set) => set.status === 'done').length} / {sets.length}
                </span>
                <Icon name="arrow" size={15} />
              </button>
              <Reveal open={setsOpen} id="current-set-details">
                <ol
                  className="qt-set-progress"
                  aria-label={reviewOnly ? 'Review progress' : freeDrill ? 'Drill progress' : 'Set progress'}
                >
                  {sets.map((set, index) => (
                    <li
                      key={set.id}
                      className={`qt-set-status qt-set-status--${set.status}${index === currentSetIndex ? ' qt-set-status--current' : ''}`}
                      aria-current={index === currentSetIndex ? 'step' : undefined}
                    >
                      <span className="qt-set-marker">
                        {set.status === 'done' ? <Icon name="check" size={16} /> : index + 1}
                      </span>
                      <span>
                        {set.label ||
                          (set.mode === 'watch'
                            ? 'Video review'
                            : set.mode === 'practice'
                              ? 'Practice this drill'
                              : `Set ${set.setNumber || index + 1}`)}
                        {set.side && <small>{set.side === 'left' ? 'Left foot' : 'Right foot'}</small>}
                      </span>
                      <small>
                        {set.status === 'done'
                          ? set.mode === 'watch'
                            ? 'Reviewed'
                            : set.prescriptionMet === false
                              ? 'Ended early'
                              : 'Done'
                          : index === currentSetIndex
                            ? 'Current'
                            : set.status === 'stopped'
                              ? 'Unfinished'
                              : 'Pending'}
                      </small>
                    </li>
                  ))}
                </ol>
              </Reveal>
            </div>
          )}
        </section>
        {!rest && nextDrill && nextDrill.id !== drill.id && (
          <p className="pb-up-next">
            Up next: <strong>{nextDrill.title}</strong>
          </p>
        )}
      </article>
      <PracticeActionDock
        standaloneDrill={standaloneDrill}
        previousActual={previousActual}
        handsFree={coach}
        fieldMode={fieldMode}
        onStandardDisplay={() => setFieldMode(false)}
        drill={drill}
        drillIndex={drillIndex}
        drillCount={count}
        finalRow={finalRow}
        observedExpiry={observedExpiry}
        recordDestination={recordDestination}
        cooldownFollows={finalRow && !!prescribedCooldown(assignment)}
        sets={sets}
        currentSetIndex={currentSetIndex}
        phase={phase}
        primaryLabel={primaryLabel}
        onPrimary={onPrimary}
        disabled={disabled}
        practiceSeconds={practiceSeconds}
        practicePaused={practicePaused}
        onTogglePracticePause={onTogglePracticePause}
        remainingSeconds={remainingSeconds}
        totalSeconds={totalSeconds}
        restPaused={restPaused}
        onPauseRest={onPauseRest}
        onResumeRest={onResumeRest}
        onAdjustRest={onAdjustRest}
        onStop={onStop}
        onRecordStopped={onRecordStopped}
        onUndo={onUndo}
        onQuit={onFinish}
        onReviewUnfinished={onReviewUnfinished}
        actualValue={actualValue}
        onActualChange={onActualChange}
      />
    </div>
  )
}
