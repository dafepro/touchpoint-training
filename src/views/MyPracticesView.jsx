import { useEffect, useId, useMemo, useRef, useState } from 'react'
import Icon from '../components/Icon.jsx'
import KickableBall from '../components/KickableBall.jsx'
import PracticeContinuation from '../components/PracticeContinuation.jsx'
import PracticePreparation from '../components/PracticePreparation.jsx'
import PracticeSequence from '../components/PracticeSequence.jsx'
import Reveal from '../components/Reveal.jsx'
import { newestSessions } from '../domain/player-history.js'
import { compactTarget, drillPrescriptionKey } from '../domain/drill-selection.js'
import { practiceKey } from '../domain/practice-favorites.js'
import { isUnfinishedSession } from '../domain/practice-continuation.js'
import { Button, EmptyState, countLabel } from '../components/ui.jsx'

function recentIdentity(session) {
  return session.origin === 'single-drill'
    ? 'drill/' + drillPrescriptionKey(session.assignment.drills[0])
    : practiceKey(session.assignment)
}

export function recentPracticeSessions(history = [], activeSession) {
  const candidates = history.filter(session => session.assignment?.drills?.length && (!activeSession || session.id !== activeSession.id)).reverse()
  if (activeSession?.assignment?.drills?.length) candidates.push(activeSession)
  const ordered = newestSessions(candidates)
  const unfinished = ordered.filter(isUnfinishedSession)
  const found = new Set(unfinished.map(recentIdentity))
  const recent = [...unfinished]
  for (const session of ordered) {
    const identity = recentIdentity(session)
    if (found.has(identity)) continue
    recent.push(session)
    found.add(identity)
  }
  return recent
}

// Keep a closing plan mounted for its height transition, then release its videos.
function PracticeCard({
  practice,
  standaloneDrill,
  unfinished,
  showDate,
  onContinueSession,
  onStartOverSession,
  chosen,
  starred,
  showLineup,
  recent,
  onSelect,
  onStart,
  onStartDrill,
  onAdapt,
  onShare,
  onStar,
  onOpenDrill,
  onWatchDrill,
  disabled
}) {
  const [retained, setRetained] = useState(chosen)
  const panelId = useId()
  useEffect(() => {
    if (chosen) {
      setRetained(true)
      return
    }
    const timer = window.setTimeout(() => setRetained(false), 260)
    return () => window.clearTimeout(timer)
  }, [chosen])
  return (
    <article className="pb-library-card" data-selected={chosen} data-unfinished={!!unfinished}
      aria-label={unfinished ? (standaloneDrill ? 'Unfinished drill' : 'Unfinished practice') : undefined}>
      {unfinished && (
        <PracticeContinuation compact session={unfinished} onContinue={onContinueSession} disabled={disabled} showDate={showDate}>
          <Button variant="text" onClick={() => onStartOverSession(unfinished)} disabled={disabled || !onStartOverSession}>
            Start over
          </Button>
        </PracticeContinuation>
      )}
      <button
        type="button"
        className="pb-practice-choice"
        aria-expanded={chosen}
        aria-controls={panelId}
        onClick={onSelect}
      >
        {unfinished ? <span>{standaloneDrill ? 'Drill details' : 'Practice details'}</span> : <span>
          <strong>{practice.title}</strong>
          <small className={showLineup ? 'pb-saved-lineup' : undefined}>
            {standaloneDrill ? `Drill · ${compactTarget(practice.drills[0])}` : showLineup ? (
              <span>
                {practice.drills.slice(0, 5).map(drill => drill.title).join(' · ')}
                {practice.drills.length > 5 && ` · +${practice.drills.length - 5} more`}
              </span>
            ) : countLabel(practice.drills.length, 'drill')}
            {starred && (!showLineup || recent) && (
              <>
                <span aria-hidden="true"> · </span>
                <Icon name="star" size={12} /> Saved
              </>
            )}
          </small>
        </span>}
        <Icon name="down" size={18} />
      </button>
      <Reveal id={panelId} open={chosen}>
        {(chosen || retained) && (
          <section className="pb-practice-sheet pb-selected-practice" aria-label={standaloneDrill ? 'Selected drill' : 'Selected whole practice'}>
            {!standaloneDrill && <PracticePreparation practice={practice} />}
            <div className="pb-selected-start">
              {!unfinished && <Button icon="forward" disabled={disabled} onClick={() => standaloneDrill ? onStartDrill(practice.drills[0]) : onStart(practice)}>
                {standaloneDrill ? 'Do drill again' : 'Start this practice'}
              </Button>}
              {!standaloneDrill && onStar && (
                <button
                  type="button"
                  className="pb-star-button"
                  aria-label={starred ? 'Remove from My practices' : 'Save practice'}
                  aria-pressed={starred}
                  disabled={disabled}
                  onClick={() => onStar(practice)}
                >
                  <Icon name="star" size={21} />
                </button>
              )}
            </div>
            {!standaloneDrill && <PracticeSequence drills={practice.drills} onOpenDrill={onOpenDrill} onWatchDrill={onWatchDrill} />}
            <div className="pb-practice-secondary">
              <Button variant="text" icon="pencil" disabled={disabled} onClick={() => onAdapt(practice)}>
                {standaloneDrill ? 'Build a practice with this drill' : 'Make it fit today'}
              </Button>
              {!standaloneDrill && onShare && (
                <Button variant="text" icon="share" onClick={() => onShare(practice)}>
                  Share
                </Button>
              )}
            </div>
          </section>
        )}
      </Reveal>
    </article>
  )
}

export default function MyPracticesView({
  value,
  onChange,
  saved = [],
  history = [],
  activeSession,
  onContinueSession,
  onStartOverSession,
  featured,
  onStart,
  onStartDrill,
  onAdapt,
  onNew,
  onImport,
  onShare,
  onStar,
  onOwnDrill,
  onOpenDrill,
  onWatchDrill,
  disabled = false
}) {
  const collectionHeading = useRef(null)
  const search = useRef(null),
    tabs = useRef(null)
  const savedKeys = useMemo(() => new Set(saved.map(practiceKey)), [saved])
  const toggleSaved = (practice) => {
    const focused = document.activeElement
    onStar?.(practice)
    requestAnimationFrame(() => {
      if (focused && !focused.isConnected)
        tabs.current?.querySelector('[aria-pressed="true"]')?.focus({ preventScroll: true })
    })
  }
  const [localView, setLocalView] = useState({ tab: null, selected: null, query: '' })
  const { tab: chosenTab, selected, query } = value || localView
  const update = (fields) => (onChange || setLocalView)((current) => ({ ...current, ...fields }))
  const setSelected = (selected) => update({ selected })
  const setQuery = (query) => update({ query, selected: null })
  const recent = useMemo(() => recentPracticeSessions(history, activeSession), [history, activeSession])
  const tab = chosenTab === 'recent' ? 'recent' : 'saved'
  const collection = tab === 'saved' ? saved.map(assignment => ({ assignment })) : recent
  const titleCounts = new Map()
  for (const { assignment } of collection) titleCounts.set(assignment.title, (titleCounts.get(assignment.title) || 0) + 1)
  const list = collection.filter(
    ({ assignment: item }) =>
      !query.trim() ||
      `${item.title} ${item.drills.map((drill) => drill.title).join(' ')}`
        .toLocaleLowerCase()
        .includes(query.trim().toLocaleLowerCase())
  )
  const changeTab = (tab) => update({ tab, selected: null, query: '' })
  return (
    <div className="qt-view pb-library pb-home">
      <header className="pb-view-heading pb-home-heading">
        <h1 className="qt-visually-hidden">My practices</h1>
        <nav className="pb-home-shortcuts" aria-label="Practice shortcuts">
          <button type="button" onClick={() => {
            collectionHeading.current.focus({ preventScroll: true })
            collectionHeading.current.scrollIntoView({ block: 'start' })
          }}>
            <Icon name="bookmark" size={16} /> My playbook
          </button>
          <button type="button" onClick={onNew} disabled={disabled}>
            <Icon name="plus" size={17} /> Create practice
          </button>
        </nav>
        <KickableBall />
      </header>
      {featured}
      <section className="pb-home-collection" aria-label="Your practice collection">
        <div className="pb-section-heading">
          <h2 tabIndex={-1} ref={collectionHeading}>My playbook</h2>
          <Icon name="bookmark" size={18} />
        </div>
        <div ref={tabs} className="pb-tabs" role="group" aria-label="Your practices">
          {[
            ['saved', 'Saved', saved.length],
            ['recent', 'Recent', recent.length]
          ].map(([key, label, count]) => (
            <button key={key} type="button" aria-pressed={tab === key} onClick={() => changeTab(key)}>
              {label}
              {count > 0 && <span>{count}</span>}
            </button>
          ))}
        </div>
        {collection.length > 4 && (
          <label className="qt-practice-search pb-library-search">
            <Icon name="search" size={18} />
            <input
              ref={search}
              type="search"
              aria-label="Find a practice"
              placeholder="Find a practice or drill…"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value)
              }}
            />
          </label>
        )}
        {list.length ? (
          <div className="pb-practice-choices" aria-label={`${tab === 'saved' ? 'Saved' : 'Recent'} practices`}>
            {list.map(record => {
              const { assignment: practice, origin } = record
              const standaloneDrill = origin === 'single-drill'
              const unfinished = tab === 'recent' && isUnfinishedSession(record)
              const key = unfinished ? 'session/' + record.id : (standaloneDrill ? 'drill/' : '') + practiceKey(practice)
              return (
                <PracticeCard
                  key={key}
                  practice={practice}
                  standaloneDrill={standaloneDrill}
                  unfinished={unfinished ? record : null}
                  showDate={titleCounts.get(practice.title) > 1}
                  onContinueSession={onContinueSession}
                  onStartOverSession={onStartOverSession}
                  chosen={key === selected}
                  starred={!standaloneDrill && savedKeys.has(practiceKey(practice))}
                  showLineup={practice.id.startsWith('mix-') || titleCounts.get(practice.title) > 1}
                  recent={tab === 'recent'}
                  onSelect={() => setSelected(key === selected ? '' : key)}
                  onStart={(practice) => onStart(practice, tab === 'saved' ? 'saved' : 'repeat')}
                  onStartDrill={onStartDrill}
                  onAdapt={onAdapt}
                  onShare={onShare}
                  onStar={onStar ? toggleSaved : undefined}
                  onOpenDrill={onOpenDrill}
                  onWatchDrill={onWatchDrill}
                  disabled={disabled}
                />
              )
            })}
          </div>
        ) : (
          <EmptyState
            title={query ? 'No matching practice' : tab === 'saved' ? 'No saved practices' : 'No recent practices'}
            icon="clipboard"
            action={query ? 'Clear search' : undefined}
            onAction={() => {
              setQuery('')
              search.current?.focus()
            }}
          >
            {query ? 'Try a practice name or a drill inside it.' : tab === 'saved' ? '' : ''}
          </EmptyState>
        )}
      </section>
      <section className="pb-home-tools" aria-label="Make practice yours">
        <div className="pb-home-create">
          {onImport && (
            <Button variant="secondary" icon="qr" onClick={onImport} disabled={disabled}>
              Import practice
            </Button>
          )}
          <Button variant="secondary" icon="pencil" disabled={disabled} onClick={onOwnDrill}>
            Create drill
          </Button>
        </div>
      </section>
    </div>
  )
}
