import CoachReviewDesk from '../components/CoachReviewDesk.jsx'
import { useEffect, useRef, useState } from 'react'
import { Button, countLabel, Notice } from '../components/ui.jsx'
import Icon from '../components/Icon.jsx'
import Disclosure from '../components/Disclosure.jsx'
import Reveal from '../components/Reveal.jsx'
import { youtubeId } from '../domain/demonstration.js'
import CoachRecipients, { emptyRecipient } from '../components/CoachRecipients.jsx'
import CoachPracticeShare from '../components/CoachPracticeShare.jsx'
import CoachReadyAlerts from '../components/CoachReadyAlerts.jsx'
import {
  COACH_BRIEF_LIMIT,
  validateCoachRequest,
  parseRecipients,
  collectRecipients,
  displayContact
} from '../domain/coach-request.js'

const draftKey = 'quicktrack.coach-draft.v1'
function readDraft() {
  try {
    const value = JSON.parse(sessionStorage.getItem(draftKey))
    if (
      !value ||
      typeof value.brief !== 'string' ||
      value.brief.length > COACH_BRIEF_LIMIT ||
      !/^[a-f0-9-]{36}$/.test(value.id)
    )
      return null
    const contact = value.recipientDraft
    const recipientDraft =
      contact &&
      ['email', 'sms'].includes(contact.channel) &&
      typeof contact.name === 'string' &&
      contact.name.length <= 60 &&
      typeof contact.address === 'string' &&
      contact.address.length <= 254
        ? contact
        : emptyRecipient()
    return {
      ...value,
      recipients: parseRecipients(value.recipients),
      recipientDraft
    }
  } catch {
    return null
  }
}
const busy = new Set([
  'queued',
  'processing',
  'creating_pr',
  'revising',
  'retrying_revision',
  'publishing',
  'ready',
  'submitted',
  'notifying'
])
const statusLabel = {
  queued: 'Queued',
  processing: 'Finding drills',
  creating_pr: 'Preparing review',
  revising: 'Updating practice',
  retrying_revision: 'Retrying revision',
  submitted: 'Awaiting approval',
  publishing: 'Publishing practice',
  closed: 'Request closed',
  notification_setup: 'Practice ready',
  rejected: 'Needs a clearer brief',
  failed: 'Could not finish',
  attention: 'Needs attention',
  ready: 'Practice ready',
  notifying: 'Sending notifications',
  notified: 'Practice ready',
  notification_attention: 'Practice ready · check notifications'
}
async function api(path, options) {
  let response
  try {
    response = await fetch(`/api/coach/${path}`, {
      credentials: 'same-origin',
      redirect: 'error',
      ...options
    })
  } catch {
    throw Object.assign(
      new Error(
        'Could not reach the coaching service. Your draft is preserved. If your coach session expired, sign in again.'
      ),
      { signIn: path !== 'config' }
    )
  }
  if (response.status === 401)
    throw Object.assign(new Error('Sign in to see your coaching requests.'), {
      signIn: true
    })
  if (!response.headers.get('content-type')?.includes('application/json'))
    throw new Error('The coaching service is temporarily unavailable. Your draft is still here.')
  const data = await response.json()
  if (!response.ok) throw new Error(data.error || 'The coaching service is unavailable.')
  return data
}
function RequestDetails({ job }) {
  return (
    <Disclosure className="pb-request-details" summary="Request details">
      {job.plan?.goal && <p className="pb-request-focus"><strong>Practice focus</strong><span>{job.plan.goal}</span></p>}
      {job.brief && <p className="pb-request-focus"><strong>Coach’s brief</strong><span>{job.brief}</span></p>}
      {job.plan && (
        <Disclosure summary={`${job.plan.drills.length} ${job.plan.drills.length === 1 ? 'drill' : 'drills'}`}>
          <ol className="pb-coach-drills">
            {job.plan.drills.map((drill, index) => (
              <li key={index}>
                {youtubeId(drill.demonstrationUrl) && (
                  <a
                    className="pb-coach-video-preview"
                    href={drill.demonstrationUrl}
                    target="_blank"
                    rel="noreferrer"
                    aria-label={`Watch demonstration: ${drill.title}`}
                  >
                    <img
                      src={`https://i.ytimg.com/vi/${youtubeId(drill.demonstrationUrl)}/mqdefault.jpg`}
                      alt=""
                      loading="lazy"
                    />
                    <span>
                      <Icon name="play" size={16} />
                    </span>
                  </a>
                )}
                <strong>{drill.title}</strong>
                <span>
                  {drill.sets} × {drill.mode === 'time' ? `${drill.durationSec}s` : `${drill.reps} reps`}
                  {drill.side === 'each' ? ' each side' : ''}
                </span>
                <p>{drill.focus}</p>
                <div>
                  {drill.sources.map((source) => (
                    <a key={source.url} href={source.url} target="_blank" rel="noreferrer">
                      {source.title}
                      <Icon name="arrow" size={12} />
                    </a>
                  ))}
                </div>
              </li>
            ))}
          </ol>
        </Disclosure>
      )}
      {job.submitterEmail && <p className="pb-coach-submitter">Requested by {job.submitterEmail}</p>}
      {job.recipients?.length > 0 && (
        <Disclosure
          summary={`${job.recipients.length} ${job.recipients.length === 1 ? 'recipient' : 'recipients'} · private`}
        >
          <ul className="pb-coach-private-contacts">
            {job.recipients.map((item) => (
              <li key={item.address}>
                <strong>{item.name || (item.channel === 'email' ? 'Email' : 'Text')}</strong>
                <span>{displayContact(item)}</span>
              </li>
            ))}
          </ul>
        </Disclosure>
      )}
      {(job.prUrl || job.issueUrl || job.progress || job.reason) && (
        <div className="pb-coach-technical">
          <h4>Technical details</h4>
          {job.reason && <p>{job.reason}</p>}
          {job.progress && (
            <p>
              {job.progress.message}{' '}
              {job.progress.url && (
                <a href={job.progress.url} target="_blank" rel="noreferrer">
                  Build details
                </a>
              )}
            </p>
          )}
          {(job.prUrl || job.issueUrl) && (
            <a href={job.prUrl || job.issueUrl} target="_blank" rel="noreferrer">
              {job.prUrl ? 'Open pull request' : 'Open issue'}
            </a>
          )}
          {job.headSha && (
            <p>
              Version: <code>{job.headSha.slice(0, 12)}</code>
            </p>
          )}
        </div>
      )}
    </Disclosure>
  )
}

const publicationSteps = ['Build', 'Publish', 'Verify link']
const publicationStages = {
  building: { step: 'Build', message: 'Building the approved practice.' },
  waiting_build: { step: 'Build', message: 'Waiting for the build to start.' },
  retrying_ci: { step: 'Build', message: 'Retrying the build.' },
  checks_failed: { step: 'Build', message: 'The build needs attention.', blocked: true },
  validating: { step: 'Publish', message: 'Checking the release before deployment.' },
  deploying: { step: 'Publish', message: 'Publishing the approved practice.' },
  retrying_deploy: { step: 'Publish', message: 'Retrying publication.' },
  deployment_failed: { step: 'Publish', message: 'Publication needs attention.', blocked: true },
  deployed: { step: 'Verify link', message: 'Checking the live practice link.' }
}

function PublicationProgress({ job }) {
  const stage = job.progress?.stage
  let progress = publicationStages[stage]
  if (!progress) {
    if (job.status === 'submitted') progress = { step: 'Build', message: 'Checking the approved version.' }
    else if (stage === 'passed') progress = { step: 'Publish', message: 'Build passed. Waiting for deployment.' }
    else progress = { step: 'Build', message: 'Preparing the approved practice.' }
  }
  const { message, blocked } = progress
  const step = publicationSteps.indexOf(progress.step)
  return (
    <div className="pb-publication" data-blocked={blocked || undefined}>
      <p role="status"><Icon name={blocked ? 'warning' : 'clock'} size={17} />{message}</p>
      <ol className="pb-coach-progress" aria-label="Publication progress">
        {publicationSteps.map((label, index) => (
          <li key={label} data-state={index < step ? 'done' : index === step ? 'current' : 'waiting'}
            aria-current={index === step ? 'step' : undefined}>
            <span>{index < step ? <Icon name="check" size={12} /> : index + 1}</span>{label}
          </li>
        ))}
      </ol>
      {blocked && job.progress.url && <a href={job.progress.url} target="_blank" rel="noreferrer">Inspect failed run</a>}
    </div>
  )
}

function RequestCard({ job, onRevise, onRetry, retrying, onReview, canReview }) {
  const ready = !!job.practiceUrl
  const publishing = !ready && (job.status === 'publishing' || (job.status === 'submitted' && job.deskApproved))
  const review = !ready && !publishing && job.status === 'submitted'
  const title = job.publishedTitle || job.plan?.title
  const recipientCount = job.recipientCount ?? job.recipients?.length ?? 0
  const requestTitle = title || (job.brief?.length > 85 ? job.brief.slice(0, 82).trimEnd() + '…' : job.brief) || 'Practice request'
  let label = statusLabel[job.status] || 'Request received'
  if (publishing) label = 'Publishing practice'
  else if (ready && !['notification_attention', 'notifying'].includes(job.status)) label = 'Practice ready'
  else if (!ready && ['ready', 'notified', 'notifying', 'notification_attention', 'notification_setup'].includes(job.status))
    label = 'Checking practice link'
  return (
    <article id={`coach-request-${job.id}`} className="pb-coach-request" tabIndex={-1} aria-label={requestTitle}>
      <div className="pb-coach-request-meta">
        <span className="qt-eyebrow">{label}</span>
        <time dateTime={new Date(job.createdAt).toISOString()}>
          {new Date(job.createdAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
        </time>
      </div>
      <h3>{requestTitle}</h3>
      {ready ? (
        <>
          <CoachPracticeShare url={job.practiceUrl} recipients={job.recipients} />
          {job.status === 'notification_attention' && (
            <p role="status">{job.notifications?.some(item => item.status === 'opt_in_required')
              ? 'A recipient hasn’t opted in to texts. Share the link yourself.'
              : 'Some notifications need attention. You can share the link yourself.'}</p>
          )}
        </>
      ) : publishing ? <PublicationProgress job={job} /> : (
        <>
          {job.reason && <p className="pb-coach-reason" role="status">{job.reason}</p>}
          {review && (job.plan && job.reviewPractice && job.headSha
            ? <Button className="pb-request-primary" icon="clipboard" onClick={() => onReview(job)}>
                {canReview ? 'Review practice' : 'View practice'}
              </Button>
            : (job.prUrl || job.issueUrl) && <a className="qt-button qt-button--primary pb-request-primary"
                href={job.prUrl || job.issueUrl} target="_blank" rel="noreferrer">
                {job.prUrl ? 'Review pull request' : 'View proposal'} <Icon name="arrow" size={16} />
              </a>)}
          {job.canRetryRevision && (
            <Button className="pb-request-primary" disabled={retrying} onClick={() => onRetry(job)}>Retry revision</Button>
          )}
          {['failed', 'rejected'].includes(job.status) && (
            <Button className="pb-request-primary" icon="pencil" onClick={() => onRevise(job)}>Revise brief</Button>
          )}
          {job.status === 'attention' && !job.canRetryRevision && (job.progress?.url || job.prUrl) && (
            <a className="pb-request-inspect" href={job.progress?.url || job.prUrl} target="_blank" rel="noreferrer">Inspect request</a>
          )}
        </>
      )}
      <div className="pb-request-summary">
        {job.plan && <span>{countLabel(job.plan.drills.length, 'drill')}</span>}
        {recipientCount > 0 && <span>{countLabel(recipientCount, 'recipient')}</span>}
        {ready && <a href={job.practiceUrl}>Open practice <Icon name="forward" size={14} /></a>}
      </div>
      {(job.brief || title || job.submitterEmail || recipientCount > 0 || job.prUrl || job.issueUrl || job.progress) &&
        <RequestDetails job={job} />}
    </article>
  )
}
export default function CoachView() {
  const [draft] = useState(readDraft)
  const [config, setConfig] = useState(null),
    [jobs, setJobs] = useState([]),
    [brief, setBrief] = useState(draft?.brief || ''),
    [recipients, setRecipients] = useState(draft?.recipients || []),
    [recipientDraft, setRecipientDraft] = useState(draft?.recipientDraft || emptyRecipient()),
    [authenticated, setAuthenticated] = useState(false),
    [checkingAccess, setCheckingAccess] = useState(true),
    [composerOpen, setComposerOpen] = useState(true),
    [coach, setCoach] = useState(null),
    [error, setError] = useState(''),
    [signIn, setSignIn] = useState(false),
    [sending, setSending] = useState(false),
    [accepted, setAccepted] = useState(false)
  const [retrying, setRetrying] = useState(null)
  const [reviewId, setReviewId] = useState(null)
  const requestId = useRef(draft?.id || crypto.randomUUID()),
    live = useRef(true),
    initialized = useRef(false),
    focusComposer = useRef(false),
    heading = useRef(null),
    briefField = useRef(null)
  useEffect(() => {
    live.current = true
    let timer,
      cancelled = false,
      refreshing = false
    const refresh = async () => {
      if (refreshing || cancelled) return
      refreshing = true
      clearTimeout(timer)
      try {
        const settings = await api('config')
        if (cancelled) return
        setConfig(settings)
        if (!settings.configured) setCheckingAccess(false)
        if (settings.configured) {
          const data = await api('requests')
          if (cancelled) return
          setJobs(data.requests)
          if (!initialized.current) {
            initialized.current = true
            setComposerOpen(
              !data.requests.length || !!(draft?.brief || draft?.recipients?.length || draft?.recipientDraft?.address)
            )
          }
          setCheckingAccess(false)
          setCoach(data.coach || null)
          setAuthenticated(true)
          setSignIn(false)
          setError('')
          timer = setTimeout(refresh, data.requests.some((job) => busy.has(job.status)) ? 5000 : 30000)
        }
      } catch (failure) {
        if (!cancelled) {
          setCheckingAccess(false)
          if (failure.signIn) setAuthenticated(false)
          setSignIn(!!failure.signIn)
          setError(failure.message)
          if (!failure.signIn) timer = setTimeout(refresh, 30000)
        }
      } finally {
        refreshing = false
      }
    }
    const onVisible = () => {
      if (document.visibilityState === 'visible') void refresh()
    }
    document.addEventListener('visibilitychange', onVisible)
    void refresh()
    return () => {
      cancelled = true
      live.current = false
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [accepted])
  useEffect(() => {
    try {
      if (brief || recipients.length || recipientDraft.address || recipientDraft.name)
        sessionStorage.setItem(
          draftKey,
          JSON.stringify({
            id: requestId.current,
            brief,
            recipients,
            recipientDraft
          })
        )
      else sessionStorage.removeItem(draftKey)
    } catch {
      /* Drafting still works when browser storage is unavailable. */
    }
  }, [brief, recipients, recipientDraft])
  useEffect(() => {
    if (!composerOpen || !focusComposer.current) return
    let cancelled = false
    const frame = requestAnimationFrame(async () => {
      const reveal = briefField.current?.closest('.qt-reveal')
      await Promise.allSettled((reveal?.getAnimations() || []).map((animation) => animation.finished))
      if (!cancelled && live.current) {
        briefField.current?.focus()
        focusComposer.current = false
      }
    })
    return () => {
      cancelled = true
      cancelAnimationFrame(frame)
    }
  }, [composerOpen, brief])
  const submit = async (event) => {
    event.preventDefault()
    if (sending) return
    setError('')
    try {
      const payload = {
        id: requestId.current,
        brief,
        recipients: collectRecipients(recipients, recipientDraft)
      }
      validateCoachRequest(payload)
      setSending(true)
      const job = await api('requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      })
      if (!live.current) return
      setJobs((current) => [job, ...current.filter((item) => item.id !== job.id)])
      setBrief('')
      setRecipients([])
      setRecipientDraft(emptyRecipient())
      requestId.current = crypto.randomUUID()
      setComposerOpen(false)
      setAccepted((value) => !value)
      requestAnimationFrame(async () => {
        const reveal = document.getElementById('coach-composer')
        await Promise.allSettled((reveal?.getAnimations() || []).map((animation) => animation.finished))
        if (!live.current) return
        heading.current?.focus({ preventScroll: true })
        heading.current?.scrollIntoView({
          block: 'start',
          behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'
        })
      })
    } catch (failure) {
      if (live.current) {
        setError(failure.message)
        if (failure.signIn) {
          setSignIn(true)
          setAuthenticated(false)
        }
      }
    } finally {
      if (live.current) setSending(false)
    }
  }
  const revise = (job) => {
    focusComposer.current = true
    setComposerOpen(true)
    requestId.current = crypto.randomUUID()
    setBrief(job.brief)
    setRecipients([])
    setRecipientDraft(emptyRecipient())
    setError('')
    if (composerOpen) requestAnimationFrame(() => briefField.current?.focus())
  }
  const retryRevision = async (job) => {
    if (retrying) return
    setRetrying(job.id)
    try {
      const updated = await api('requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ retryRequestId: job.id })
      })
      if (!live.current) return
      setJobs((current) => current.map((item) => (item.id === job.id ? updated : item)))
      setAccepted((value) => !value)
    } catch (failure) {
      if (live.current) setError(failure.message)
    } finally {
      if (live.current) setRetrying(null)
    }
  }
  const review = async (job, input) => {
    const updated = await api('requests', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reviewRequestId: job.id, headSha: job.headSha, ...input })
    })
    if (!live.current) return
    setJobs((current) => current.map((item) => (item.id === job.id ? updated : item)))
    setAccepted((value) => !value)
  }
  const editBrief = (value) => {
    setBrief(value)
    requestId.current = crypto.randomUUID()
  }
  if (!authenticated)
    return (
      <div className="qt-view pb-coach pb-coach-gate">
        <p className="qt-eyebrow">QuickTrack coaching</p>
        <h1>Coach’s desk</h1>
        <div className="pb-coach-gate-card">
          <Icon name="pencil" size={26} />
          <h2>{config && !config.configured ? 'Assistant setup is pending' : 'Sign in to coach'}</h2>
          {checkingAccess && !error ? (
            <p role="status">Checking coach access…</p>
          ) : config?.configured || signIn ? (
            <a className="pb-coach-signin" href="/api/coach/login">
              Continue with Google <Icon name="arrow" size={16} />
            </a>
          ) : (
            <p>The coaching service isn’t available yet.</p>
          )}
          {error && !signIn && <p role="alert">{error}</p>}
          <a className="pb-coach-back" href="#/">
            Back to practice
          </a>
        </div>
      </div>
    )
  return (
    <div className="qt-view pb-coach">
      <header className="pb-view-heading">
        <div>
          <h1>Coach’s desk</h1>
        </div>
        <CoachReadyAlerts jobs={jobs} />
      </header>
      {error && !composerOpen && (
        <Notice title="Request needs attention" tone="error">
          {error}
        </Notice>
      )}
      {config?.paused && <Notice title="Coach requests are paused">Your draft is saved.</Notice>}
      {jobs.length > 0 && (
        <div className="pb-request-list-heading">
          <h2 ref={heading} tabIndex={-1}>Your requests</h2>
          <button
            className="pb-coach-compose-toggle"
            type="button"
            aria-expanded={composerOpen}
            aria-controls="coach-composer"
            onClick={() => {
              focusComposer.current = !composerOpen
              setComposerOpen((value) => !value)
            }}
          >
            <Icon name="plus" size={18} />
            <span>{composerOpen ? 'Close draft' : 'New practice'}</span>
            {!composerOpen && brief && <small>Draft saved</small>}
          </button>
        </div>
      )}
      <Reveal open={composerOpen} id="coach-composer" className="pb-coach-composer">
        <form onSubmit={submit} className="pb-coach-form">
          <label className="qt-field">
            <span>What should the player work on?</span>
            <textarea
              ref={briefField}
              required
              minLength={20}
              maxLength={COACH_BRIEF_LIMIT}
              rows={4}
              value={brief}
              disabled={sending}
              onChange={(event) => editBrief(event.target.value)}
              placeholder="15 minutes of close control. One ball, two cones, both feet. Quick, accurate touches."
            />
          </label>
          <div className="pb-coach-hints">
            <span>Goal · time · equipment · player level</span>
            <span aria-live="off">
              {brief.length} / {COACH_BRIEF_LIMIT}
            </span>
          </div>
          <CoachRecipients
            recipients={recipients}
            onChange={(value) => {
              setRecipients(value)
              requestId.current = crypto.randomUUID()
            }}
            draft={recipientDraft}
            onDraft={(value) => {
              setRecipientDraft(value)
              requestId.current = crypto.randomUUID()
            }}
            channels={config?.channels}
            email={coach?.email}
            disabled={sending}
          />
          {error && (
            <Notice title={signIn ? 'Coach sign-in needed' : 'Request needs attention'} tone="error">
              {error}
            </Notice>
          )}
          <Button type="submit" icon="arrow" disabled={sending || !config?.configured || config?.paused || signIn}>
            {sending ? 'Creating practice…' : 'Create practice'}
          </Button>
          {(brief || recipients.length || recipientDraft.address || recipientDraft.name) && (
            <button
              type="button"
              className="pb-coach-clear"
              disabled={sending}
              onClick={() => {
                setBrief('')
                setRecipients([])
                setRecipientDraft(emptyRecipient())
                setError('')
                requestId.current = crypto.randomUUID()
              }}
            >
              Clear draft
            </button>
          )}
        </form>
      </Reveal>
      {jobs.length > 0 && (
        <section className="pb-coach-requests" aria-label="Your coaching requests">
          {jobs.map((job) => (
            <RequestCard
              key={job.id}
              job={job}
              onRevise={revise}
              onRetry={retryRevision}
              canReview={coach?.canReview}
              retrying={retrying === job.id}
              onReview={(job) => setReviewId(job.id)}
            />
          ))}
        </section>
      )}
      {reviewId && jobs.some((job) => job.id === reviewId) && (
        <CoachReviewDesk
          key={reviewId}
          job={jobs.find((job) => job.id === reviewId)}
          canReview={coach?.canReview}
          paused={config?.paused}
          onReview={review}
          onClose={() => {
            setReviewId(null)
            requestAnimationFrame(() => {
              // Approval removes the button that opened the dialog. Return to the same request.
              if (document.activeElement === document.body)
                document.getElementById(`coach-request-${reviewId}`)?.focus({ preventScroll: true })
            })
          }}
        />
      )}
    </div>
  )
}
