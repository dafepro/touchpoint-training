import Icon from './Icon.jsx'

export function HomePracticeActions({ children, alternative, onStartAudio, disabled }) {
  if (!alternative && !onStartAudio) return children
  return (
    <div className="pb-home-start-options" data-coached={onStartAudio ? (alternative ? 'home' : 'single') : undefined}>
      {children}
      {alternative}
      {onStartAudio && (
        <button type="button" className="pb-audio-start" onClick={onStartAudio} disabled={disabled}>
          <Icon name="volume" size={17} /> Start with audio
        </button>
      )}
    </div>
  )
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
