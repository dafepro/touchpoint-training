import { useEffect, useId, useState } from 'react'
import Reveal from './Reveal.jsx'
import Icon from './Icon.jsx'
import { remainingSetup } from '../domain/practice-timing.js'
import Disclosure from './Disclosure.jsx'

const label = value => { const text = value.replace(/^futbol:/, '').replace(/[-_]/g, ' '); return text.charAt(0).toUpperCase() + text.slice(1) }

// Reorganize supplied wording; never generate coaching cues or training quantities.
export function coachingBrief(drill) {
  const paragraphs = (Array.isArray(drill.instructions) ? drill.instructions : [drill.instructions || ''])
    .flatMap(line => line.split(/\n+/)).map(line => line.trim()).filter(Boolean)
  const writtenSetup = paragraphs.filter(line => /^Setup:\s*\S/i.test(line))
  const lines = paragraphs.filter(line => !writtenSetup.includes(line))
    .flatMap(line => line.split(/(?<=[.!?])\s+/)).filter(Boolean)
  const credit = lines.filter(line => /^(Demonstration:|Video by )/.test(line))
  const reminders = lines.filter(line => /^(Practice at your own pace; open the demonstration whenever you need a reminder\.)$/.test(line))
  const focus = lines.filter(line => /^(Focus:\s*|Keep |Focus on |Aim for |Remember )/i.test(line))
  const steps = lines.filter(line => !credit.includes(line) && !focus.includes(line) && !reminders.includes(line))
  const requirements = drill.metadata?.requirements
  const setup = writtenSetup.map(line => line.replace(/^Setup:\s*/i, ''))
  const kit = (requirements?.equipment || []).map(label)
  if (requirements?.space) kit.push(`${requirements.space.lengthM} × ${requirements.space.widthM} m`)
  return { steps, focus: focus.map(line => line.replace(/^Focus:\s*/i, '')), credit, setup, kit, reminders }
}

// The active player needs the movement and setup together. The preview below
// keeps the complete drill available for planning and coach review.
export function ActiveDrillBrief({ drill, practiceNote, handledWarmupCue }) {
  const brief = coachingBrief(drill)
  const { focus, kit, credit, reminders } = brief
  const setup = brief.setup.map((line) => remainingSetup(line, handledWarmupCue)).filter(Boolean)
  const steps = brief.steps.map((line) => remainingSetup(line, handledWarmupCue)).filter(Boolean)
  const [cue, secondCue, ...remaining] = steps.length ? steps : focus
  const focusNotes = steps.length ? focus : []
  return (
    <div className="pb-active-brief">
      {cue && (
        <section className="pb-movement">
          <h2>{steps.length ? 'Do the drill' : 'Focus'}</h2>
          <p>{cue}</p>
          {secondCue && <p>{secondCue}</p>}
        </section>
      )}
      {(setup.length > 0 || kit.length > 0) && (
        <section className="pb-active-setup">
          <h2>Setup</h2>
          {setup.map((text, index) => <p key={index}>{text}</p>)}
          {kit.length > 0 && <small>{kit.join(' · ')}</small>}
        </section>
      )}
      {(remaining.length > 0 || focusNotes.length > 0 || practiceNote || credit.length > 0 || reminders.length > 0) && (
        <Disclosure summary="Drill details">
          {remaining.length > 0 && <ul>{remaining.map((line, index) => <li key={index}>{line}</li>)}</ul>}
          {focusNotes.length > 0 && <section><h3>Focus</h3><p>{focusNotes.join(' ')}</p></section>}
          {practiceNote && <section><h3>Practice note</h3><p>{practiceNote}</p></section>}
          {reminders.length > 0 && <p>{reminders.join(' ')}</p>}
          {credit.length > 0 && <p>{credit.join(' ')}</p>}
        </Disclosure>
      )}
    </div>
  )
}

export default function CoachingBrief({ drill }) {
  const { steps, focus, credit, setup: writtenSetup, kit, reminders } = coachingBrief(drill)
  const setup = [...writtenSetup, ...kit]
  const [notesOpen, setNotesOpen] = useState(false)
  const notesId = useId()
  useEffect(() => setNotesOpen(false), [drill.id])
  return <div className="qt-coaching-brief">
    {setup.length > 0 && <section><h2>Setup</h2><p className="qt-equipment">{setup.join(' · ')}</p></section>}
    {steps.length > 0 && <section><h2>Do the drill</h2><ol>{steps.map((line, index) => <li key={index}>{line}</li>)}</ol></section>}
    {focus.length > 0 && <section><h2>Focus</h2><ul>{focus.map((line, index) => <li key={index}>{line}</li>)}</ul></section>}
    {(credit.length > 0 || reminders.length > 0) && <div className="qt-coaching-notes"><button type="button" aria-expanded={notesOpen} aria-controls={notesId} onClick={() => setNotesOpen(value => !value)}><span>Notes &amp; video credit</span><Icon name="arrow" size={14}/></button><Reveal open={notesOpen} id={notesId}><p>{[...reminders, ...credit].join(' ')}</p></Reveal></div>}
  </div>
}
