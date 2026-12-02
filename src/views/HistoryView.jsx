import { useId, useState } from 'react'
import Reveal from '../components/Reveal.jsx'
import Icon from '../components/Icon.jsx'
import {
  Badge,
  Button,
  EmptyState,
  LoadingState,
  PageHeading,
  countLabel,
  formatClock,
  isVideoReview,
  isSelfPacedPractice
} from '../components/ui.jsx'
import { recordedReps, sessionOriginLabel, setResults, newestSessions, sessionPracticeTime, sessionTimestamp } from '../domain/player-history.js'

export default function HistoryView({
  sessions = [],
  onOpenSession,
  onResume,
  onResumeSaved,
  onExport,
  onRestore,
  loading = false,
  embedded = false,
  selectedDay,
  onClearDay
}) {
  return (
    <section
      className={embedded ? 'qt-me-history' : 'qt-view qt-history'}
      aria-label="Session history"
      id={embedded ? 'player-history' : undefined}
    >
      {embedded ? (
        <div className="qt-me-section-heading">
          <div>
            <h2>History</h2>
          </div>
          <span className="qt-me-count">{sessions.length}</span>
        </div>
      ) : (
        <PageHeading title="History" />
      )}
      {selectedDay && (
        <div className="qt-history-filter">
          <span>
            {new Date(`${selectedDay}T12:00:00`).toLocaleDateString(undefined, {
              month: 'short',
              day: 'numeric',
              year: 'numeric'
            })}
          </span>
          <Button variant="text" onClick={onClearDay}>
            Show all
          </Button>
        </div>
      )}
      {loading ? (
        <LoadingState label="Loading history" />
      ) : (
        <div className="qt-history-list">
          {sessions.length ? (
            newestSessions(sessions).map((session) => {
              const time = sessionPracticeTime(session)
              const review = isVideoReview(session.assignment)
              const timestamp = sessionTimestamp(session)
              const { full, total } = setResults(session.rows)
              const origin = sessionOriginLabel(session)
              const reps = recordedReps(session.rows)
              const work = [
                reps != null && countLabel(reps, 'rep'),
                time.measuredRows > 0 && `${formatClock(Math.floor(time.seconds))} timed work`
              ].filter(Boolean).join(' · ')
              const unit = review ? 'videos reviewed' : isSelfPacedPractice(session.assignment) ? 'drills practiced'
                : session.rows?.some(row => ['practice', 'watch'].includes(row.mode)) ? 'steps complete' : 'sets complete'
              const resumable = session.status === 'partial' && onResumeSaved
              return (
                <div key={session.id} className={resumable ? 'qt-history-entry has-resume' : 'qt-history-entry'}>
                  <button
                    type="button"
                    className="qt-history-row"
                    onClick={() =>
                      session.status === 'active' && onResume ? onResume(session) : onOpenSession?.(session)
                    }
                  >
                    <span
                      className={`qt-history-symbol${session.status === 'completed' ? ' qt-history-symbol--complete' : ''}`}
                    >
                      <Icon name={review ? 'video' : session.status === 'completed' ? 'check' : 'clock'} size={23} />
                    </span>
                    <span className="qt-history-copy">
                      <span className="qt-history-meta">
                        {session.dateLabel ||
                          (Number.isFinite(timestamp)
                            ? new Date(timestamp).toLocaleDateString(undefined, {
                                month: 'short',
                                day: 'numeric',
                                year: 'numeric'
                              })
                            : 'Date not recorded')}
                        {origin && <span className="qt-history-assigned">{origin}</span>}
                      </span>
                      <strong>{session.title || session.assignment?.title || 'Practice session'}</strong>
                      <span className="qt-history-bottom">
                        <Badge
                          tone={
                            session.status === 'completed'
                              ? 'complete'
                              : session.status === 'active'
                                ? 'active'
                                : 'neutral'
                          }
                        >
                          {session.status === 'completed'
                            ? review
                              ? 'Reviewed'
                              : 'Complete'
                            : session.status === 'active'
                              ? 'Resume'
                              : review
                                ? 'Partly reviewed'
                                : 'Partial'}
                        </Badge>
                        <span>{work || `${full}/${total} ${unit}`}</span>
                      </span>
                      {!work && time.unmeasuredRows > 0 && <span className="qt-history-duration">Practice time not tracked</span>}
                    </span>
                    <Icon name="arrow" size={18} />
                  </button>
                  {resumable && <button type="button" className="qt-history-resume" aria-label={`Resume ${session.assignment.title}`}
                    onClick={() => onResumeSaved(session)}>Resume <Icon name="forward" size={15} /></button>}
                </div>
              )
            })
          ) : (
            <EmptyState
              title={selectedDay ? 'No sessions on this day' : 'Your first session starts here'}
              icon="history"
            >
              {selectedDay ? 'Choose another day or show all history.' : 'Finish a practice to build your history.'}
            </EmptyState>
          )}
        </div>
      )}
      {!embedded && <HistoryStorage onExport={onExport} onRestore={onRestore} />}
    </section>
  )
}

export function HistoryStorage({ onExport, onRestore }) {
  const [open, setOpen] = useState(false)
  const id = useId()
  return (
    <section className="qt-backup-disclosure">
      <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen((value) => !value)}>
        <Icon name="download" size={16} />
        <span>Backup &amp; device storage</span>
        <Icon name="arrow" size={14} />
      </button>
      <Reveal open={open} id={id}>
        <p>
          History stays in this browser. Export before changing devices or clearing site data. Player details are saved
          separately.
        </p>
        <div className="qt-history-backup-actions">
          {onExport && (
            <Button variant="text" icon="download" onClick={onExport}>
              Export a backup
            </Button>
          )}
          {onRestore && (
            <Button variant="text" onClick={onRestore}>
              Restore a backup
            </Button>
          )}
        </div>
      </Reveal>
    </section>
  )
}
