import { isYouTubeMedia } from '../domain/demonstration.js'
import { hasDemonstration } from '../domain/drill-library.js'
import { useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import CoachingBrief from './CoachingBrief.jsx'
import DrillDemonstration from './DrillDemonstration.jsx'
import Dialog from './Dialog.jsx'
import Icon from './Icon.jsx'
import { prescriptionLabel } from './ui.jsx'

export default function DrillPreview({ drill, sample, onPlaybackError }) {
  const [showDemo, setShowDemo] = useState(false)
  const player = useRef(null)
  const hosted = hasDemonstration(drill) && !isYouTubeMedia(drill.media)
  const openDemo = event => {
    event.currentTarget.focus({ preventScroll: true })
    flushSync(() => setShowDemo(true))
    if (hosted) player.current?.play()?.catch(() => {})
  }
  return <div className="qt-drill-preview">
    <div className="qt-work-target"><strong>{prescriptionLabel(drill)}</strong>{drill.restSec != null && <span>{drill.restSec}s rest</span>}</div>
    <CoachingBrief drill={drill} />
    <button className="qt-demo-trigger" type="button" aria-haspopup="dialog" aria-expanded={showDemo} onClick={openDemo}>
      <span className="qt-demo-thumb" aria-hidden="true">
        {hosted && drill.media.poster ? <img src={drill.media.poster} alt=""/> : <Icon name="ball" size={30}/>}
        <span><Icon name={hosted ? 'play' : 'clipboard'} size={18}/></span>
      </span>
      <span>{hosted ? 'Watch demonstration' : 'Show movement'}</span><Icon name="arrow" size={18}/>
    </button>
    {showDemo && <Dialog title={drill.title} className="qt-video-dialog" onClose={() => setShowDemo(false)}>
      <DrillDemonstration drill={drill} playerRef={player} media={drill.media} title={drill.title} sample={sample} autoPlay onPlaybackError={onPlaybackError}/>
    </Dialog>}
  </div>
}
