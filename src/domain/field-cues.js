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

export function nextDrillPrompt(drill) {
  const title = drill?.title?.trim() || ''
  const pronounceable = title.length > 0 && title.length <= 55 && /[a-z]/i.test(title) &&
    !/\S{25,}|\d{6}|https?:|www\.|[^a-z0-9 &'’().,–—-]/i.test(title)
  return pronounceable ? `Next, ${title}. Tap start when ready.` : 'Next drill. Tap start when ready.'
}
