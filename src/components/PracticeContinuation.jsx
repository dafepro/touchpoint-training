import { useId } from 'react'
import { continuationDetail } from '../domain/practice-continuation.js'
import { sessionTimestamp } from '../domain/player-history.js'
import { HomePracticeActions } from './PracticeFinder.jsx'
import { Button, isVideoReview } from './ui.jsx'

export default function PracticeContinuation({ session, onContinue, disabled, alternative, compact = false, showDate = false, children }) {
  const detailId = useId()
  const drill = session.origin === 'single-drill'
  const label = drill ? 'Resume drill' : isVideoReview(session.assignment) ? 'Resume review' : 'Continue practice'
  const Heading = compact ? 'h3' : 'h2'
  const detail = continuationDetail(session)
  const timestamp = sessionTimestamp(session)
  const date = showDate && Number.isFinite(timestamp) ? new Date(timestamp) : null
  const action = (
    <Button className="pb-assignment-start" icon="play" aria-describedby={detail ? detailId : undefined}
      onClick={() => onContinue(session)} disabled={disabled || !onContinue}>
      {label}
    </Button>
  )
  return (
    <div className={compact ? 'pb-continuation pb-continuation--recent' : 'pb-continuation'}>
      <div className="pb-checkpoint-heading">
        <span className="pb-state-chip">{drill ? 'Drill in progress' : 'In progress'}</span>
        {date && <time dateTime={date.toISOString()}>{date.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</time>}
        <Heading>{session.assignment.title}</Heading>
      </div>
      {detail && <p className="pb-checkpoint-detail" id={detailId}>{detail}</p>}
      <HomePracticeActions alternative={alternative}>
        {children ? <div className="pb-continue-actions">{action}{children}</div> : action}
      </HomePracticeActions>
    </div>
  )
}
