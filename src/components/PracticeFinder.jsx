import Icon from './Icon.jsx'

export function HomePracticeActions({ children, alternative }) {
  return alternative ? <div className="pb-home-start-options">{children}{alternative}</div> : children
}

export default function PracticeFinder({ onMix, onBrowse, disabled }) {
  return (
    <>
      <button className="pb-find-practice" type="button" onClick={onBrowse} disabled={disabled}>
        <Icon name="ball" size={19} />
        <span>Do one drill</span>
      </button>
      <button className="pb-find-more" type="button" onClick={onMix} disabled={disabled}>
        <Icon name="shuffle" size={16} />
        <span>Find a practice</span>
      </button>
    </>
  )
}
