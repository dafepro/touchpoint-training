// Cues describe the timer, never certify work. No queued audio after suspension.
export function fieldCue(previous, current) {
  if (!previous || !current.visible || !previous.visible || current.paused) return null
  if (current.phase !== previous.phase) {
    if (current.phase === 'working') return 'work'
    if (current.phase === 'rest') return 'rest'
    if (current.phase === 'review' || (previous.phase === 'rest' && current.phase === 'ready')) return 'end'
  }
  if (
    current.identity === previous.identity &&
    current.phase === previous.phase &&
    !previous.paused &&
    current.countdown &&
    ['working', 'rest'].includes(current.phase) &&
    current.seconds >= 1 &&
    current.seconds <= 3 &&
    previous.seconds === current.seconds + 1
  )
    return 'count'
  return null
}

const foot = row => row?.side === 'left' ? 'Left foot' : row?.side === 'right' ? 'Right foot' : ''
const duration = seconds => `${seconds} ${seconds === 1 ? 'second' : 'seconds'}`
export function nextDrillPrompt(drill) {
  const title = drill?.title?.trim() || ''
  const pronounceable = title.length > 0 && title.length <= 55 && /[a-z]/i.test(title) &&
    !/\S{25,}|https?:|www\.|[^a-z0-9 &'’().,–—-]/i.test(title)
  return pronounceable ? `Next, ${title}. Tap start when ready.` : 'Next drill. Tap start when ready.'
}
export function spokenSetCue(previous, current) {
  if (current.paused || current.blocked) return null
  const { phase, seconds, row, drill } = current
  const changed = !previous || previous.phase !== phase || previous.row?.id !== row?.id ||
    previous.paused || previous.blocked
  if (changed) {
    if (phase === 'working' && row?.mode === 'time')
      return seconds <= 0 ? null : `${foot(row) || `Set ${row.setNumber}`}. ${duration(seconds)}.`
    if (phase === 'rest')
      return seconds <= 3 ? 'Rest.' : `Rest for ${duration(seconds)}.${foot(row) ? ` Next, ${foot(row).toLowerCase()}.` : ''}`
    if (phase === 'review') return 'Check your time on your phone.'
    if (phase === 'cooldown') return 'Sets complete. Cooldown is next.'
    if (phase === 'complete') return 'Sets complete. Tap finish to save.'
    if (phase === 'ready' && row?.status !== 'stopped') {
      if (!previous) return 'Hands free ready. Start when ready.'
      return nextDrillPrompt(drill)
    }
  }
  if (previous && previous.phase === phase && previous.row?.id === row?.id &&
      !previous.paused && !previous.blocked && (phase === 'rest' || (phase === 'working' && row?.mode === 'time')) &&
      seconds >= 1 && seconds <= 3 && previous.seconds === seconds + 1)
    return ['One.', 'Two.', 'Three.'][seconds - 1]
  return null
}
