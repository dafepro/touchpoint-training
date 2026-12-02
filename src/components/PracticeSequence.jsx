import { demonstrationThumbnail, isYouTubeMedia } from '../domain/demonstration.js'
import { useEffect, useId, useRef } from 'react'
import Icon from './Icon.jsx'
import { compactTarget, drillSelectionKey } from '../domain/drill-selection.js'
import { hasDemonstration } from '../domain/drill-library.js'

export function DrillThumbnail({ drill, onClick, disabled, label }) {
  const video = hasDemonstration(drill)
  const thumbnail = useRef(null)
  useEffect(() => {
    const element = thumbnail.current
    if (!element) return
    let visible = false, positioned = false
    // Paused native video can retain an empty compositor surface while its
    // expanding card is offscreen. Request its static frame once it is visible.
    const showFrame = () => {
      if (!visible || positioned || element.readyState < 2) return
      positioned = true
      element.currentTime = Math.min(0.12, element.duration / 2)
    }
    element.addEventListener('loadeddata', showFrame)
    const observer = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; showFrame() })
    observer.observe(element)
    return () => { observer.disconnect(); element.removeEventListener('loadeddata', showFrame) }
  }, [drill.media.path])
  return <button type="button" className={`pb-media-thumb${video ? ' has-video' : ''}`} onClick={onClick} disabled={disabled || !onClick} aria-label={label || `${video ? 'Watch' : 'Instructions for'} ${drill.title}`}>
    {video && isYouTubeMedia(drill.media) ? <img src={demonstrationThumbnail(drill.media)} alt="" loading="lazy" /> : video ? <video ref={thumbnail} src={`${drill.media.path}#t=0.1`} muted playsInline preload="metadata" tabIndex="-1" aria-hidden="true" /> : <Icon name="ball" size={22} />}
    <span className="pb-media-action" aria-hidden="true"><Icon name={video ? 'play' : 'arrow'} size={16} /></span>
  </button>
}

export default function PracticeSequence({ drills = [], onOpenDrill, onWatchDrill, compact = false, focusDrillIds, focusLabel, changedDrill }) {
  const sequenceId = useId()
  return <ol className={`qt-drill-list pb-drill-sequence${compact ? ' is-compact' : ''}`} aria-label="Drills in this practice">
    {drills.map((drill, index) => <li className="qt-drill-row pb-drill-strip" key={changedDrill === undefined ? drill.id : drillSelectionKey(drill)} data-replaced={drill.id === changedDrill || undefined}>
      <span className="qt-drill-number" aria-hidden="true">{String(index + 1).padStart(2, '0')}</span>
      <button type="button" className="pb-drill-name" disabled={!onOpenDrill} onClick={() => onOpenDrill?.(drill, index)} aria-label={`Instructions for ${drill.title}`} aria-describedby={focusDrillIds?.includes(drill.id) ? `${sequenceId}-focus-${index}` : undefined}><strong>{drill.title}</strong><small>{compactTarget(drill)}</small>
        {focusDrillIds?.includes(drill.id) && <span id={`${sequenceId}-focus-${index}`} className="pb-drill-focus"><Icon name="flag" size={12} />{focusLabel}</span>}
      </button>
      <DrillThumbnail drill={drill} onClick={hasDemonstration(drill) ? () => (onWatchDrill || onOpenDrill)?.(drill, index) : () => onOpenDrill?.(drill, index)} />
    </li>)}
  </ol>
}
