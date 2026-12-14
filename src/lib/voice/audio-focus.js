// A preference can be saved without opening an audio session or starting speech.
const key = 'quicktrack-training:coach-music'

export function pauseDuringSpeech() {
  try { return localStorage.getItem(key) !== 'mix' } catch { return true }
}

export function saveMusicPreference(pause) {
  try { localStorage.setItem(key, pause ? 'pause' : 'mix') } catch { /* Session only. */ }
}

export function audioMode() {
  try {
    if (navigator.audioSession?.type) return 'session'
    // Chrome for Android treats Web Audio as ambient. Its media player can
    // instead request a short interruption when the duration is known.
    if (/Android/i.test(navigator.userAgent) && /Chrome\//.test(navigator.userAgent) &&
        typeof Audio === 'function' && typeof URL.createObjectURL === 'function') return 'android'
  } catch { /* No audio session support, or restricted document. */ }
  return 'system'
}

export function createCueFocus() {
  let held, timeout

  function release() {
    clearTimeout(timeout)
    const current = held
    held = null
    if (!current) return
    try {
      if (current.session.type === current.type) current.session.type = current.previous
    } catch { /* Never override another player's change or retry on teardown. */ }
  }

  function begin(pause) {
    clearTimeout(timeout)
    try {
      const session = navigator.audioSession
      if (held && held.session === session && held.type === session.type && held.pause === pause) return true
      release()
      const previous = session?.type
      if (previous !== 'auto' && previous !== 'ambient') return false
      for (const type of pause ? ['transient-solo', 'transient'] : ['transient']) {
        try {
          if (session.type !== previous) break
          session.type = type
          // A browser may silently ignore a type even when the API exists.
          if (session.type === type) {
            held = { session, previous, type, pause }
            return true
          }
        } catch { /* Try a brief mix if exclusive speech is unavailable. */ }
      }
    } catch { release() }
    return false
  }

  function end(continuing) {
    // Bridge the small pauses in "instructions, three, two, one, Go".
    // Give music back if synthesis takes longer or the next beat never comes.
    if (held && continuing) timeout = setTimeout(release, 1250)
    else release()
  }
  return { begin, end, release }
}
