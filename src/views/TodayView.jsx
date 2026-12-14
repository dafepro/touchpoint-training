import { useState } from 'react'
import PracticeSketch from '../components/PracticeSketch.jsx'
import Disclosure from '../components/Disclosure.jsx'
import Dialog from '../components/Dialog.jsx'
import InfoButton from '../components/InfoButton.jsx'
import { HomePracticeActions } from '../components/PracticeFinder.jsx'
import Icon from '../components/Icon.jsx'
import PracticePreparation from '../components/PracticePreparation.jsx'
import PracticeSequence from '../components/PracticeSequence.jsx'
import { Badge, Button, EmptyState, LoadingState, Notice, countLabel, isVideoReview } from '../components/ui.jsx'

export default function TodayView({
  assignment,
  activeSession,
  onStart,
  onStartAudio,
  onResume,
  alternative,
  onOpenDrill,
  onWatchDrill,
  loading = false,
  error,
  onRetry,
  sample = false,
  kind = 'assigned',
  onBuild,
  onShare,
  onRandom,
  onOwnDrill,
  disabled = false,
  preview = false,
  compact = false,
  onSave,
  saved = false,
  onStar,
  starred = false
}) {
  const [noteFor, setNoteFor] = useState(null)
  const noteKey = JSON.stringify([assignment?.id, assignment?.revision])
  const [detailsOpened, setDetailsOpened] = useState(false)
  const sameEdition =
    !!activeSession &&
    activeSession.assignmentId === assignment?.id &&
    activeSession.assignmentRevision === assignment?.revision
  const standaloneDrill = activeSession?.origin === 'single-drill'
  const reviewOnly = isVideoReview(assignment)
  const label = sameEdition
    ? standaloneDrill ? 'Resume drill' : reviewOnly ? 'Resume review' : 'Resume practice'
    : reviewOnly
      ? 'Start review'
      : 'Start practice'
  return (
    <div className={`qt-view qt-today pb-today${compact ? ' pb-featured-assignment' : ''}`}>
      {loading ? (
        <LoadingState />
      ) : error ? (
        <Notice title="Assignment could not load" tone="error" action="Try again" onAction={onRetry}>
          {error}
        </Notice>
      ) : !assignment ? (
        <EmptyState title="No assigned practice yet">Choose your own practice to get moving.</EmptyState>
      ) : (
        <>
          {activeSession && !sameEdition && !preview && (
            <Notice title={standaloneDrill ? 'A drill is still in progress' : 'A practice is still in progress'} action={standaloneDrill ? 'Resume drill' : 'Resume'} onAction={onResume}>
              {activeSession.assignment?.title || 'Your current practice'}
            </Notice>
          )}
          <section className="qt-assignment-card pb-practice-sheet" aria-label="Complete practice">
            <div className="qt-assignment-body">
              <div className="qt-card-meta">
                <Badge tone="active">
                  {preview
                    ? 'Player preview'
                    : kind === 'shared'
                      ? 'Shared practice'
                      : kind === 'personal'
                        ? 'Your practice'
                        : 'Featured practice'}
                </Badge>
                {compact && onStar && (
                  <button
                    type="button"
                    className="pb-star-button"
                    aria-label={starred ? 'Remove assigned practice from My practices' : 'Save assigned practice'}
                    aria-pressed={starred}
                    disabled={disabled}
                    onClick={onStar}
                  >
                    <Icon name="star" size={18} />
                  </button>
                )}
              </div>
              {compact ? (
                <div className="pb-assignment-hero">
                  <h2>{assignment.title}</h2>
                  <PracticeSketch />
                </div>
              ) : (
                <h1>{assignment.title}</h1>
              )}
              {!compact && (
                <p className="pb-practice-caption">
                  {countLabel(assignment.drills.length, reviewOnly ? 'video' : 'drill')}
                  <span aria-hidden="true"> · </span> {reviewOnly ? 'Reference session' : 'One complete practice'}
                </p>
              )}
              <PracticePreparation practice={assignment} />
              <HomePracticeActions alternative={alternative}
                onStartAudio={!activeSession && !reviewOnly && !preview ? onStartAudio : undefined}
                disabled={disabled || !onStart}>
                <Button
                  icon="forward"
                  className="qt-assignment-start pb-practice-start"
                  disabled={preview || disabled || (sameEdition ? !onResume : !onStart)}
                  onClick={sameEdition ? onResume : onStart}
                >
                  {preview ? 'Start practice' : label}
                </Button>
              </HomePracticeActions>
              {assignment.note && (
                <>
                  <InfoButton open={noteFor === noteKey} onOpen={() => setNoteFor(noteKey)}>Practice note</InfoButton>
                  {noteFor === noteKey && (
                    <Dialog title="Practice note" onClose={() => setNoteFor(null)}>
                      <p className="pb-practice-note"><span>{assignment.note}</span></p>
                    </Dialog>
                  )}
                </>
              )}
              {compact ? (
                <Disclosure
                  className="pb-featured-details"
                  summary={`See the ${assignment.drills.length} drills`}
                  onOpenChange={(open) => {
                    if (open) setDetailsOpened(true)
                  }}
                >
                  {detailsOpened && (
                    <PracticeSequence
                      drills={assignment.drills}
                      onOpenDrill={onOpenDrill}
                      onWatchDrill={onWatchDrill}
                    />
                  )}
                </Disclosure>
              ) : (
                <PracticeSequence drills={assignment.drills} onOpenDrill={onOpenDrill} onWatchDrill={onWatchDrill} />
              )}
              {!compact && (onSave || onStar) && (
                <div className="pb-receive-actions">
                  <Button
                    variant="secondary"
                    icon="star"
                    aria-pressed={saved}
                    disabled={disabled}
                    onClick={onStar || onSave}
                  >
                    {saved ? 'Remove from My practices' : 'Save practice'}
                  </Button>
                </div>
              )}
              {reviewOnly && <p className="qt-fine-print">Video review does not record athletic work.</p>}
              {sample && (
                <p className="qt-fine-print">Sample assignment · quantities are examples, not training advice.</p>
              )}
            </div>
          </section>
          {onBuild && (
            <Button variant="text" className="pb-choose-practice" icon="arrow" disabled={disabled} onClick={onBuild}>
              {kind === 'shared' ? 'Make a copy' : 'Choose my own practice'}
            </Button>
          )}
          {onShare && (
            <Button variant="text" onClick={onShare}>
              Share assignment
            </Button>
          )}
        </>
      )}
      {!assignment && alternative}
      {(onRandom || onOwnDrill) && (
        <section className="pb-quick-start" aria-label="Practice your way">
          <div className="pb-section-heading">
            <h2>Practice your way</h2>
            <span>No plan needed</span>
          </div>
          <div className="pb-quick-actions">
            {onRandom && (
              <button type="button" onClick={onRandom} disabled={disabled}>
                <Icon name="shuffle" size={22} />
                <span>
                  <strong>Surprise me</strong>
                  <small>A mix that fits your setup</small>
                </span>
                <Icon name="arrow" size={16} />
              </button>
            )}
            {onOwnDrill && (
              <button type="button" onClick={onOwnDrill} disabled={disabled}>
                <Icon name="pencil" size={22} />
                <span>
                  <strong>Create drill</strong>
                  <small>Create it. Track your work.</small>
                </span>
                <Icon name="arrow" size={16} />
              </button>
            )}
          </div>
        </section>
      )}
    </div>
  )
}
