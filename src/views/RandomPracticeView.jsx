import { useId, useMemo, useRef, useState } from 'react'
import { generateRandomPractice, DEFAULT_RANDOM_CONTEXT, RANDOM_SETUP_CHOICES } from '../domain/random-practice.js'
import PracticeSequence from '../components/PracticeSequence.jsx'
import { Button, Notice, countLabel } from '../components/ui.jsx'
import Icon from '../components/Icon.jsx'
import Dialog from '../components/Dialog.jsx'
import Reveal from '../components/Reveal.jsx'
import Disclosure from '../components/Disclosure.jsx'
import PracticePreparation from '../components/PracticePreparation.jsx'
import { SKILL_REGISTRY } from '../domain/metadata.js'
import { skillLabel } from '../domain/drill-selection.js'
import '../styles/practice-mix.css'

const commonFocus = ['', 'futbol:ball-control', 'futbol:dribbling', 'futbol:first-touch', 'futbol:passing', 'futbol:shooting', 'futbol:agility', 'futbol:defending']
const otherSkills = Object.keys(SKILL_REGISTRY).filter(skill => !commonFocus.includes(skill)).sort()

function focusCoverage(matches, total, focus) {
  if (matches === 1) return total === 1 ? `1 drill trains ${focus}` : `1 of ${total} drills targets ${focus}`
  if (total === 2 && matches === 2) return `Both drills train ${focus}`
  return `${matches === total ? 'All' : matches + ' of'} ${total} drills train ${focus}`
}

export default function RandomPracticeView({ library, history = [], onStart, onOpenDrill, onWatchDrill, disabled = false, initialSeed }) {
  const [seed, setSeed] = useState(() => initialSeed || crypto.randomUUID())
  const [context, setContext] = useState(() => structuredClone(DEFAULT_RANDOM_CONTEXT))
  const [setupOpen, setSetupOpen] = useState(false)
  const [focus, setFocus] = useState('')
  const [choosingFocus, setChoosingFocus] = useState(false)
  const focusButton = useRef(null)
  const setupButton = useRef(null)
  const setupId = useId()
  const [count, setCount] = useState(3)
  const [videoOnly, setVideoOnly] = useState(false)
  const [allowUnknownSpace, setAllowUnknownSpace] = useState(false)
  const proposal = useMemo(() => {
    try { return generateRandomPractice(library, { context, seed, count, videoOnly, allowUnknownSpace, history, focusSkills: focus ? [focus] : [] }) }
    catch (error) { return { error: error.message, code: error.code, reason: error.reason } }
  }, [library, context, seed, count, videoOnly, allowUnknownSpace, history, focus])
  const equipment = name => setContext(value => ({ ...value, equipment: value.equipment.includes(name) ? value.equipment.filter(item => item !== name) : [...value.equipment, name] }))
  const focusName = focus && skillLabel(focus)
  const focusMismatch = proposal.code === 'no-focus-match'
  const matches = proposal.focusDrillIds?.length || 0
  const setupSummary = [
    context.setting === 'indoor' ? 'Indoors' : 'Outdoors',
    `${context.space.lengthM} × ${context.space.widthM} m`,
    context.participants.count === 1 ? 'Solo' : 'With a partner',
    context.equipment.length ? context.equipment.join(', ') : 'No equipment'
  ].join(' · ')
  function openFocus() {
    focusButton.current?.focus({ preventScroll: true })
    setChoosingFocus(true)
  }
  function openSetup() {
    setSetupOpen(true)
    setupButton.current?.focus()
  }
  function skillChoices(skills) {
    return <div className="pb-mix-skill-list">
      {skills.map(skill => <button type="button" key={skill} aria-pressed={focus === skill}
        onClick={() => { setFocus(skill); setChoosingFocus(false) }}>
        {skill ? skillLabel(skill) : 'Any skill'}{focus === skill && <Icon name="check" size={16} />}
      </button>)}
    </div>
  }
  return <div className="pb-random-setup">
    <div className="pb-mix-options">
      <div className="pb-mix-tools">
        <button type="button" ref={focusButton} aria-haspopup="dialog" aria-expanded={choosingFocus}
          aria-label={focus ? `Change focus, ${focusName}` : 'Choose focus'} data-chosen={Boolean(focus)} onClick={openFocus}>
          <Icon name="flag" size={17} />{focusName || 'Choose focus'}<Icon name="down" size={13} />
        </button>
        <button type="button" ref={setupButton} aria-expanded={setupOpen} aria-controls={setupId}
          aria-describedby={setupId + '-summary'} onClick={() => setSetupOpen(value => !value)}>
          <Icon name="settings" size={17} />Your setup<Icon name="down" size={13} />
        </button>
      </div>
      <p className="pb-mix-setting" id={setupId + '-summary'}>{setupSummary}</p>
      <Reveal className="pb-mix-setup-fields" id={setupId} open={setupOpen}>
        <div className="qt-field-grid">
          <label className="qt-field">Where?
            <select value={context.setting} onChange={event => setContext(value => ({ ...value, setting: event.target.value }))}>
              {RANDOM_SETUP_CHOICES.settings.map(setting => <option key={setting} value={setting}>{setting === 'indoor' ? 'Indoors' : 'Outdoors'}</option>)}
            </select>
          </label>
          <label className="qt-field">Clear space
            <select value={context.space.lengthM} onChange={event => {
              const size = Number(event.target.value)
              setContext(value => ({ ...value, space: { lengthM: size, widthM: size } }))
            }}>
              {RANDOM_SETUP_CHOICES.spaces.map(size => <option key={size} value={size}>{size} × {size} m</option>)}
            </select>
          </label>
        </div>
        <fieldset className="pb-equipment-options">
          <legend>Available equipment</legend>
          {RANDOM_SETUP_CHOICES.equipment.map(item => <label key={item}>
            <input type="checkbox" checked={context.equipment.includes(item)} onChange={() => equipment(item)} />
            <span>{item}</span>
          </label>)}
        </fieldset>
        <div className="qt-field-grid">
          <label className="qt-field">Players
            <select value={context.participants.count} onChange={event => {
              const players = Number(event.target.value)
              setContext(value => ({ ...value, participants: { count: players, roles: [] } }))
            }}>
              {RANDOM_SETUP_CHOICES.players.map(players => <option key={players} value={players}>{players === 1 ? 'Just me' : 'Me + a partner'}</option>)}
            </select>
          </label>
          <label className="qt-field">How many drills?
            <select value={count} onChange={event => setCount(Number(event.target.value))}>
              {[1, 2, 3, 4, 5].map(n => <option key={n} value={n}>{countLabel(n, 'drill')}</option>)}
            </select>
          </label>
        </div>
        <label className="qt-video-filter"><span><Icon name="video" size={18} />Only drills with a demonstration</span>
          <input type="checkbox" checked={videoOnly} onChange={event => setVideoOnly(event.target.checked)} />
        </label>
        <label className="qt-video-filter"><span>Include drills with unlisted space needs</span>
          <input type="checkbox" checked={allowUnknownSpace} onChange={event => setAllowUnknownSpace(event.target.checked)} />
        </label>
        {allowUnknownSpace && <p className="qt-fine-print">Check the space before starting these drills.</p>}
      </Reveal>
    </div>
    {choosingFocus && <Dialog title="Choose focus" className="pb-mix-focus-dialog" onClose={() => setChoosingFocus(false)}>
      {skillChoices(commonFocus)}
      <Disclosure summary="More skills" className="pb-more-skills" defaultOpen={otherSkills.includes(focus)}>
        {skillChoices(otherSkills)}
      </Disclosure>
    </Dialog>}
    {focusMismatch ? (
      <section className="pb-mix-empty" aria-label="No matching drills">
        <h2><Icon name="flag" size={19} />No matching drills</h2>
        <p role="status">{proposal.error}</p>
        <div className="pb-mix-recovery">
          {!['no-drills', 'unavailable-setup'].includes(proposal.reason) && <Button variant="secondary" onClick={openSetup}>Change setup</Button>}
          <Button variant="secondary" onClick={openFocus}>Change focus</Button>
        </div>
      </section>
    ) : proposal.error ? (
      <Notice title="Try another setup" tone="warning" action="Change setup" onAction={openSetup}>
        {proposal.error}
      </Notice>
    ) : (
      <section className="pb-proposal" aria-label="Random practice proposal">
        <div className="pb-mix-heading">
          <h2>{proposal.assignment.title}</h2>
          <p role="status">{focus ? focusCoverage(matches, proposal.selectedCount, focusName.toLowerCase()) : countLabel(proposal.selectedCount, 'drill')}</p>
        </div>
        {proposal.selectedCount < count && <p className="qt-fine-print">{proposal.selectedCount} of {count} requested drills fit this setup.</p>}
        {proposal.warnings.map(warning => <p className="pb-proposal-warning" key={warning}><Icon name="info" size={14} />{warning}</p>)}
        <div className="pb-mix-start">
          <Button className="pb-practice-start" icon="forward" aria-label="Start this practice" disabled={disabled} onClick={() => onStart(proposal.assignment)}>
            Start
          </Button>
          <PracticePreparation practice={proposal.assignment} compact />
        </div>
        <PracticeSequence key={proposal.assignment.id} drills={proposal.assignment.drills} onOpenDrill={onOpenDrill} onWatchDrill={onWatchDrill} compact
          focusDrillIds={matches < proposal.selectedCount ? proposal.focusDrillIds : undefined} focusLabel={focusName} />
      </section>
    )}
    {!focusMismatch && <div className="pb-editor-actions">
      {!proposal.assignment && <Button icon="forward" disabled>Start this practice</Button>}
      <Button variant="secondary" icon="shuffle" disabled={disabled || !proposal.canShuffle}
        onClick={() => setSeed(crypto.randomUUID())}>Shuffle again</Button>
    </div>}
    {!proposal.error && !proposal.canShuffle && <p className="qt-fine-print">Only one lineup fits these choices.</p>}
  </div>
}
