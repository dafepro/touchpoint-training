import { useId, useState } from 'react'
import Reveal from './Reveal.jsx'
import Icon from './Icon.jsx'
import { remainingSetup } from '../domain/practice-timing.js'
import Dialog from './Dialog.jsx'
import InfoButton from './InfoButton.jsx'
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

// Work shows one action cue. The same full guide is available during work and rest.
export function ActiveDrillBrief({ drill, practiceNote, handledWarmupCue, showCue, open, onOpen, onClose }) {
  const brief = coachingBrief(drill)
  const steps = brief.steps.map((line) => remainingSetup(line, handledWarmupCue)).filter(Boolean)
  const setup = brief.setup.map((line) => remainingSetup(line, handledWarmupCue)).filter(Boolean)
  const cue = steps[0] || brief.focus[0]
  // A prescribed hold is part of the rep itself.
  const hold = steps.slice(1).find((step) => /^(?:hold|pause)\b.*?\b\d+(?:[.–-]\d+)?[ -]*(?:sec(?:ond)?s?|counts?)\b/i.test(step))
  return (
    <div className="pb-active-brief">
      {showCue && cue && (
        <section className="pb-movement">
          <h2>{steps.length ? 'Do the drill' : 'Focus'}</h2>
          <p>{cue}</p>
          {hold && <p className="pb-cue-tempo">{hold}</p>}
        </section>
      )}
      <InfoButton open={open} onOpen={onOpen}>Drill guide</InfoButton>
      {open && (
        <Dialog title={drill.title} onClose={onClose}>
          <BriefSections brief={{ ...brief, steps, setup }} />
          {practiceNote && (
            <Disclosure className="pb-guide-note" summary="Practice note"><p>{practiceNote}</p></Disclosure>
          )}
        </Dialog>
      )}
    </div>
  )
}

export default function CoachingBrief({ drill }) {
  return <BriefSections key={drill.id} brief={coachingBrief(drill)} />
}

function BriefSections({ brief }) {
  const { steps, focus, credit, setup: writtenSetup, kit, reminders } = brief
  const setup = [...writtenSetup, ...kit]
  const [notesOpen, setNotesOpen] = useState(false)
  const notesId = useId()
  return <div className="qt-coaching-brief">
    {setup.length > 0 && <section><h2>Setup</h2><p className="qt-equipment">{setup.join(' · ')}</p></section>}
    {steps.length > 0 && <section><h2>Do the drill</h2><ol>{steps.map((line, index) => <li key={index}>{line}</li>)}</ol></section>}
    {focus.length > 0 && <section><h2>Focus</h2><ul>{focus.map((line, index) => <li key={index}>{line}</li>)}</ul></section>}
    {(credit.length > 0 || reminders.length > 0) && <div className="qt-coaching-notes"><button type="button" aria-expanded={notesOpen} aria-controls={notesId} onClick={() => setNotesOpen(value => !value)}><span>Notes &amp; video credit</span><Icon name="arrow" size={14}/></button><Reveal open={notesOpen} id={notesId}><p>{[...reminders, ...credit].join(' ')}</p></Reveal></div>}
  </div>
}
