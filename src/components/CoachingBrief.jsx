import { useId, useMemo, useState } from 'react'
import Reveal from './Reveal.jsx'
import Icon from './Icon.jsx'
import { activeGuidance, coachingBrief } from '../domain/drill-guidance.js'
import Dialog from './Dialog.jsx'
import InfoButton from './InfoButton.jsx'
import Disclosure from './Disclosure.jsx'

// Work shows one action cue. The same full guide is available during work and rest.
export function ActiveDrillBrief({ drill, practiceNote, handledWarmupCue, showCue, open, onOpen, onClose }) {
  const brief = useMemo(() => coachingBrief(drill, handledWarmupCue), [drill, handledWarmupCue])
  const { heading, cue, details } = activeGuidance(drill, brief)
  return (
    <div className="pb-active-brief">
      {showCue && cue && (
        <section className="pb-movement">
          <h2>{heading}</h2>
          <p>{cue}</p>
          {details.map(line => <p className="pb-cue-tempo" key={line}>{line}</p>)}
        </section>
      )}
      <InfoButton open={open} onOpen={onOpen}>Drill guide</InfoButton>
      {open && (
        <Dialog title={drill.title} onClose={onClose}>
          <BriefSections brief={brief} />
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
  const [notesOpen, setNotesOpen] = useState(false)
  const notesId = useId()
  return <div className="qt-coaching-brief">
    {(writtenSetup.length > 0 || kit.length > 0) && (
      <section className="qt-equipment" aria-label="Setup">
        <h2>Setup</h2>
        {writtenSetup.map((line, index) => <p key={index}>{line}</p>)}
        {kit.length > 0 && <p className="qt-guide-equipment">{kit.join(' · ')}</p>}
      </section>
    )}
    {steps.length > 0 && <section><h2>Do the drill</h2><ol>{steps.map((line, index) => <li key={index}>{line}</li>)}</ol></section>}
    {focus.length > 0 && <section><h2>Focus</h2><ul>{focus.map((line, index) => <li key={index}>{line}</li>)}</ul></section>}
    {(credit.length > 0 || reminders.length > 0) && <div className="qt-coaching-notes"><button type="button" aria-expanded={notesOpen} aria-controls={notesId} onClick={() => setNotesOpen(value => !value)}><span>Notes &amp; video credit</span><Icon name="arrow" size={14}/></button><Reveal open={notesOpen} id={notesId}><p>{[...reminders, ...credit].join(' ')}</p></Reveal></div>}
  </div>
}
