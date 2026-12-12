import { useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { compactTarget, drillSelectionKey } from '../domain/drill-selection.js'
import { mixReplacementOptions, replaceMixDrill } from '../domain/random-practice.js'
import Dialog from './Dialog.jsx'
import Icon from './Icon.jsx'
import { practicePreparation } from '../domain/practice-preparation.js'
import PracticeSequence from './PracticeSequence.jsx'
import { Button, countLabel } from './ui.jsx'

function focusCoverage(matches, total, focus) {
  if (matches === 1) return total === 1 ? `1 drill trains ${focus}` : `1 of ${total} drills targets ${focus}`
  if (total === 2 && matches === 2) return `Both drills train ${focus}`
  return `${matches === total ? 'All' : matches + ' of'} ${total} drills train ${focus}`
}

function MixSwapDialog({ proposal, onSwap, onClose }) {
  const [slot, setSlot] = useState(null)
  const [showAll, setShowAll] = useState(false)
  const listId = useId()
  const previousSlot = useRef(null)
  const slotButtons = useRef([])
  const backButton = useRef(null)
  const pendingSwap = useRef(null)
  const lineup = proposal.assignment.drills
  const choices = useMemo(() => lineup.map((_, index) => mixReplacementOptions(proposal, index)), [proposal, lineup])
  useLayoutEffect(() => {
    if (slot !== null) backButton.current?.focus({ preventScroll: true })
    else if (previousSlot.current !== null) slotButtons.current[previousSlot.current]?.focus({ preventScroll: true })
  }, [slot])

  const alternatives = slot === null ? [] : choices[slot]
  const visibleChoices = showAll ? alternatives : alternatives.slice(0, 5)
  function finish() {
    if (pendingSwap.current) onSwap(pendingSwap.current.slot, pendingSwap.current.drill)
    onClose()
  }
  return <Dialog className="pb-swap-dialog" title={slot === null ? 'Swap a drill' : `Replace drill ${slot + 1}`} onClose={finish}>
    {requestClose => slot === null ? (
      <ol className="pb-swap-list" aria-label="Choose a drill to swap">
        {lineup.map((drill, index) => <li key={drill.id}>
          <button type="button" ref={node => { slotButtons.current[index] = node }} aria-label={`Swap ${drill.title}`}
            aria-describedby={`${listId}-slot-${index}`}
            onClick={() => { previousSlot.current = index; setShowAll(false); setSlot(index) }}>
            <span className="pb-swap-position" aria-hidden="true">{index + 1}</span>
            <span className="pb-swap-name"><strong>{drill.title}</strong><small id={`${listId}-slot-${index}`}>{compactTarget(drill)}{!choices[index].length && <span className="qt-visually-hidden"> · No other drill fits</span>}</small></span>
            {choices[index].length ? <Icon name="arrow" size={17} /> : <small className="pb-only-fit">Only fit</small>}
          </button>
        </li>)}
      </ol>
    ) : (
      <>
        <p className="pb-swap-current">{lineup[slot].title} <span>· {compactTarget(lineup[slot])}</span></p>
        <button className="pb-swap-back" type="button" ref={backButton} onClick={() => setSlot(null)}>
          <Icon name="back" size={16} /> Back to lineup
        </button>
        {alternatives.length ? <><ul className="pb-swap-list" aria-label="Compatible replacements">
          {visibleChoices.map((drill, index) => <li key={drillSelectionKey(drill)}>
            <button type="button" aria-label={`Use ${drill.title}`} aria-describedby={`${listId}-choice-${index}`} onClick={() => {
              if (pendingSwap.current) return
              pendingSwap.current = { slot, drill }
              requestClose()
            }}>
              <span className="pb-swap-name"><strong>{drill.title}</strong><small id={`${listId}-choice-${index}`}>{compactTarget(drill)}</small></span>
              <Icon name="forward" size={17} />
            </button>
          </li>)}
        </ul>
        {alternatives.length > 5 && <button className="pb-swap-more" type="button" aria-expanded={showAll}
          onClick={() => setShowAll(value => !value)}>{showAll ? 'Show fewer' : `Show all ${alternatives.length} alternatives`}</button>}
        </> : <div className="pb-swap-empty">
          <h3>No other drill fits</h3>
          <p>Keep this drill{lineup.length > 1 ? ', choose another spot' : ''}, or change your focus or setup.</p>
        </div>}
      </>
    )}
  </Dialog>
}

export default function SuggestedMixPreview({ original, focusName, onShuffle, onStart, onSave, isSaved, saveDisabled, onOpenDrill, onWatchDrill, disabled }) {
  const [edited, setEdited] = useState(null)
  const [swapOpen, setSwapOpen] = useState(false)
  const [announcement, setAnnouncement] = useState('')
  const [changedDrill, setChangedDrill] = useState(null)
  const proposal = edited?.baseId === original.assignment.id ? edited.proposal : original
  const { assignment, selectedCount, requestedCount, focusDrillIds, canShuffle } = proposal
  const preparation = useMemo(() => practicePreparation(assignment), [assignment])
  const { equipment, space, participants, missing } = preparation
  const gear = equipment.length ? equipment.join(', ') : missing.equipment ? 'Check equipment' : 'No equipment'
  const saved = isSaved?.(assignment)
  function swap(slot, drill) {
    const next = replaceMixDrill(proposal, slot, drill)
    setEdited({ baseId: original.assignment.id, proposal: next })
    setChangedDrill(next.assignment.drills[slot].id)
    setAnnouncement(`Replaced ${assignment.drills[slot].title} with ${drill.title}.`)
  }
  function shuffle() {
    setEdited(null)
    setChangedDrill(null)
    setAnnouncement('Mix shuffled.')
    onShuffle()
  }
  return <>
    <section className="pb-proposal" aria-label="Random practice proposal">
      <div className="pb-mix-title-row">
        <div className="pb-mix-heading">
          <h2>{assignment.title}</h2>
          <p role="status">{focusName ? focusCoverage(focusDrillIds.length, selectedCount, focusName.toLowerCase()) : countLabel(selectedCount, 'drill')}</p>
        </div>
        {onSave && <button type="button" className="pb-mix-save" aria-label={saved ? 'Saved to My playbook' : 'Save mix'}
          aria-disabled={saved || undefined} data-saved={Boolean(saved)} disabled={disabled || saveDisabled}
          onClick={() => { if (!saved && onSave(assignment)) setAnnouncement('Saved to My playbook.') }}>
          <Icon key={saved ? 'saved' : 'save'} name={saved ? 'check' : 'star'} size={17} />
          {saved ? 'Saved' : 'Save mix'}
        </button>}
      </div>
      {selectedCount < requestedCount && <p className="qt-fine-print">{selectedCount} of {requestedCount} requested drills fit this setup.</p>}
      {proposal.warnings.map(warning => <p className="pb-proposal-warning" key={warning}><Icon name="info" size={14} />{warning}</p>)}
      <div className="pb-mix-start">
        <Button className="pb-practice-start" icon="forward" aria-label="Start this practice" disabled={disabled} onClick={() => onStart(assignment)}>
          Start
        </Button>
        <div className="pb-mix-facts" role="group" aria-label="Practice requirements">
          <p className="pb-duration"><Icon name="clock" size={16} />{preparation.timeLabel}</p>
          <p><Icon name="ball" size={16} /><span>{gear}{missing.equipment && equipment.length > 0 && ' · Partial list'}</span></p>
          <p><Icon name="expand" size={16} /><span>{proposal.context.setting === 'indoor' ? 'Indoors' : 'Outdoors'} · {space ? `${space.lengthM} × ${space.widthM} m` : 'Check space'}</span></p>
          {participants?.min > 1 && <p><Icon name="user" size={16} />{participants.min} players</p>}
        </div>
      </div>
      <PracticeSequence key={original.assignment.id} drills={assignment.drills} onOpenDrill={onOpenDrill} onWatchDrill={onWatchDrill} compact
        focusDrillIds={focusDrillIds.length < selectedCount ? focusDrillIds : undefined} focusLabel={focusName} changedDrill={changedDrill} />
    </section>
    <div className="pb-mix-edit-actions">
      <button type="button" aria-haspopup="dialog" disabled={disabled} onClick={event => {
        event.currentTarget.focus({ preventScroll: true })
        setSwapOpen(true)
      }}><Icon name="swap" size={17} />Swap a drill</button>
      <button type="button" disabled={disabled || !canShuffle} onClick={shuffle}><Icon name="shuffle" size={17} />Shuffle again</button>
    </div>
    <span className="qt-visually-hidden" role="status">{announcement}</span>
    {swapOpen && <MixSwapDialog proposal={proposal} onSwap={swap} onClose={() => setSwapOpen(false)} />}
  </>
}
