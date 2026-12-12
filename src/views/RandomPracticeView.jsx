import { useId, useMemo, useRef, useState } from 'react'
import { suggestPractice, DEFAULT_RANDOM_CONTEXT, RANDOM_SETUP_CHOICES } from '../domain/random-practice.js'
import SuggestedMixPreview from '../components/SuggestedMixPreview.jsx'
import { Button, countLabel } from '../components/ui.jsx'
import Icon from '../components/Icon.jsx'
import Dialog from '../components/Dialog.jsx'
import Reveal from '../components/Reveal.jsx'
import Disclosure from '../components/Disclosure.jsx'
import { MAX_EQUIPMENT, normalizeTrainingTags, SKILL_REGISTRY } from '../domain/metadata.js'
import { skillLabel } from '../domain/drill-selection.js'
import '../styles/practice-mix.css'

const commonFocus = ['', 'futbol:ball-control', 'futbol:dribbling', 'futbol:first-touch', 'futbol:passing', 'futbol:shooting', 'futbol:agility', 'futbol:defending']
const otherSkills = Object.keys(SKILL_REGISTRY).filter(skill => !commonFocus.includes(skill)).sort()
const quickSkills = [
  ['futbol:shooting', 'Shooting'], ['futbol:dribbling', 'Dribbling'],
  ['futbol:passing', 'Passing'], ['', 'Pick for me']
]
const spaceKey = ({ lengthM, widthM }) => lengthM === widthM ? String(lengthM) : `${lengthM}x${widthM}`

function spaceChoices(library) {
  const spaces = new Map(RANDOM_SETUP_CHOICES.spaces.map(size => [String(size), { lengthM: size, widthM: size }]))
  for (const drill of library) {
    const room = drill.metadata?.requirements?.space
    if (!room || drill.mode === 'watch') continue
    const space = { lengthM: Math.max(room.lengthM, room.widthM), widthM: Math.min(room.lengthM, room.widthM) }
    spaces.set(spaceKey(space), space)
  }
  return [...spaces.values()].sort((a, b) => a.lengthM - b.lengthM || a.widthM - b.widthM)
}

export default function RandomPracticeView({ library, history = [], onStart, onSave, isSaved, saveDisabled, onOpenDrill, onWatchDrill, disabled = false, initialSeed }) {
  const [seed, setSeed] = useState(() => initialSeed || crypto.randomUUID())
  const [chosenContext, setChosenContext] = useState(null)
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
    try { return suggestPractice(library, { context: chosenContext, seed, count, videoOnly, allowUnknownSpace, history, focusSkills: focus ? [focus] : [] }) }
    catch (error) { return { error: error.message, code: error.code, reason: error.reason, alternatives: error.alternatives || [] } }
  }, [library, chosenContext, seed, count, videoOnly, allowUnknownSpace, history, focus])
  const context = chosenContext || proposal.context || DEFAULT_RANDOM_CONTEXT
  const spaces = useMemo(() => spaceChoices(library), [library])
  const gear = useMemo(() => [...new Set([...RANDOM_SETUP_CHOICES.equipment, ...library.flatMap(drill =>
    drill.mode === 'watch' ? [] : normalizeTrainingTags(drill.metadata?.requirements?.equipment || []))])], [library])
  const changeContext = fields => setChosenContext({ ...context, ...fields })
  const equipment = name => changeContext({ equipment: context.equipment.includes(name) ? context.equipment.filter(item => item !== name) : [...context.equipment, name] })
  const focusName = focus && skillLabel(focus)
  const advanced = focus && !quickSkills.some(([tag]) => tag === focus)
  const focusMismatch = proposal.code === 'no-focus-match'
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
  function applySetup(option) {
    setChosenContext(option.context)
    setVideoOnly(option.videoOnly)
    setAllowUnknownSpace(option.allowUnknownSpace)
    setSetupOpen(false)
    setupButton.current?.focus({ preventScroll: true })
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
      <div className="pb-skill-choices" role="group" aria-label="Choose a soccer skill">
        {quickSkills.map(([tag, name]) => <button key={name} type="button" aria-pressed={focus === tag}
          onClick={() => { setFocus(tag); if (!tag) setSeed(crypto.randomUUID()) }}>
          {name}
        </button>)}
      </div>
      <div className="pb-mix-tools">
        <button type="button" ref={focusButton} aria-haspopup="dialog" aria-expanded={choosingFocus}
          aria-label={advanced ? `More skills, ${focusName}` : 'More skills'} data-chosen={Boolean(advanced)} onClick={openFocus}>
          <Icon name="flag" size={16} />{advanced ? focusName : 'More skills'}<Icon name="down" size={13} />
        </button>
        <button type="button" ref={setupButton} aria-expanded={setupOpen} aria-controls={setupId}
          aria-describedby={chosenContext ? setupId + '-summary' : undefined} onClick={() => setSetupOpen(value => !value)}>
          <Icon name="settings" size={17} />Your setup<Icon name="down" size={13} />
        </button>
      </div>
      {chosenContext && <p className="pb-mix-setting" id={setupId + '-summary'}>{setupSummary}</p>}
      <Reveal className="pb-mix-setup-fields" id={setupId} open={setupOpen}>
        <div className="qt-field-grid">
          <label className="qt-field">Where?
            <select value={context.setting} onChange={event => changeContext({ setting: event.target.value })}>
              {RANDOM_SETUP_CHOICES.settings.map(setting => <option key={setting} value={setting}>{setting === 'indoor' ? 'Indoors' : 'Outdoors'}</option>)}
            </select>
          </label>
          <label className="qt-field">Clear space
            <select value={spaceKey(context.space)} onChange={event => changeContext({ space: spaces.find(space => spaceKey(space) === event.target.value) })}>
              {spaces.map(space => <option key={spaceKey(space)} value={spaceKey(space)}>{space.lengthM} × {space.widthM} m</option>)}
            </select>
          </label>
        </div>
        <fieldset className="pb-equipment-options">
          <legend>Available equipment</legend>
          {gear.map(item => <label key={item}>
            <input type="checkbox" checked={context.equipment.includes(item)}
              disabled={context.equipment.length >= MAX_EQUIPMENT && !context.equipment.includes(item)} onChange={() => equipment(item)} />
            <span>{item}</span>
          </label>)}
        </fieldset>
        <div className="qt-field-grid">
          <label className="qt-field">Players
            <select value={context.participants.count} onChange={event => {
              const players = Number(event.target.value)
              changeContext({ participants: { count: players, roles: [] } })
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
      <Disclosure summary="All other skills" className="pb-more-skills" defaultOpen={otherSkills.includes(focus)}>
        {skillChoices(otherSkills)}
      </Disclosure>
    </Dialog>}
    {proposal.error ? (
      <section className="pb-mix-empty" aria-label={focusMismatch ? 'No matching drills' : 'Try another setup'}>
        <h2><Icon name="flag" size={19} />{focusMismatch ? 'No matching drills' : 'Try another setup'}</h2>
        <p role="status">{proposal.error}</p>
        {proposal.alternatives.length > 0 && <div className="pb-setup-alternatives" aria-label="Available setups">
          {proposal.alternatives.slice(0, 2).map(option => <button type="button" key={option.label} onClick={() => applySetup(option)}>
            {option.label}<Icon name="forward" size={16} />
          </button>)}
        </div>}
        <div className="pb-mix-recovery">
          {!['no-drills', 'unavailable-setup'].includes(proposal.reason) && <Button variant="secondary" onClick={openSetup}>Change setup</Button>}
          <Button variant="secondary" onClick={openFocus}>Change focus</Button>
        </div>
      </section>
    ) : (
      <SuggestedMixPreview key={JSON.stringify([context, focus, count, videoOnly, allowUnknownSpace])}
        original={proposal} focusName={focusName} onShuffle={() => setSeed(crypto.randomUUID())}
        onStart={onStart} onSave={onSave} isSaved={isSaved} saveDisabled={saveDisabled}
        onOpenDrill={onOpenDrill} onWatchDrill={onWatchDrill} disabled={disabled} />
    )}
  </div>
}
