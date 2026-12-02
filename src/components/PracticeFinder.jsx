import { useId, useState } from 'react'
import Dialog from './Dialog.jsx'
import Icon from './Icon.jsx'

export function HomePracticeActions({ children, alternative }) {
  return alternative ? <div className="pb-home-start-options">{children}{alternative}</div> : children
}

export default function PracticeFinder({ onMix, onBrowse, disabled }) {
  const [open, setOpen] = useState(false)
  const id = useId()
  return (
    <>
      <button className="pb-find-practice" type="button" aria-haspopup="dialog" onClick={() => setOpen(true)} disabled={disabled}>
        <Icon name="search" size={19} />
        <span>Find a practice</span>
        <Icon name="arrow" size={16} />
      </button>
      {open && (
        <Dialog title="Find a practice" className="pb-finder-dialog" onClose={() => setOpen(false)}>
          <div className="pb-finder-options">
            {[
              ['shuffle', 'Surprise me', 'Get a mix for your space and gear.', onMix],
              ['ball', 'Browse drills', 'Pick a skill and play one drill.', onBrowse]
            ].map(([icon, label, description, choose]) => (
              <button key={icon} type="button" aria-labelledby={id + icon} aria-describedby={id + icon + '-hint'}
                disabled={disabled} onClick={() => { setOpen(false); choose() }}>
                <span className="pb-finder-icon"><Icon name={icon} size={22} /></span>
                <span>
                  <strong id={id + icon}>{label}</strong>
                  <small id={id + icon + '-hint'}>{description}</small>
                </span>
                <Icon name="arrow" size={16} />
              </button>
            ))}
          </div>
        </Dialog>
      )}
    </>
  )
}
