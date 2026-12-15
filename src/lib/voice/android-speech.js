import { shortAudioClips } from './short-audio.js'

// Play only the requested, device-generated speech. No background track.
// Load metadata first: Chrome treats unknown or >5 s media as persistent,
// which can stop another app without giving it a chance to resume.
export function playAndroidSpeech(buffer, { started, ended, interrupted, unavailable, canStart }) {
  const parts = []
  let index = 0, active = true, audible = false, timeout

  function stop() {
    if (!active) return
    active = false
    clearTimeout(timeout)
    for (const { media, url } of parts) {
      media.onloadedmetadata = media.onplaying = media.onended = media.onpause = media.onerror = null
      media.pause()
      media.removeAttribute('src')
      media.load()
      URL.revokeObjectURL(url)
    }
  }

  function fail(error) {
    if (!active) return
    stop()
    // A paused, interrupted or partially spoken phrase must never restart.
    if (audible || error?.name === 'AbortError') interrupted()
    else unavailable()
  }

  function play() {
    if (!active) return
    const part = parts[index]
    if (!part) {
      stop()
      ended()
      return
    }
    if (!part.ready || part.playing) return
    if (!audible && !canStart()) {
      stop()
      ended()
      return
    }
    const { media } = part
    part.playing = true
    media.onplaying = () => {
      if (!active) return
      clearTimeout(timeout)
      timeout = setTimeout(fail, media.duration * 1000 + 2500)
      if (audible) return
      audible = true
      started(() => media.currentTime)
    }
    media.onpause = () => { if (!media.ended && active) fail({ name: 'AbortError' }) }
    media.onended = () => {
      if (!active) return
      index++
      play()
    }
    try { media.play().catch(fail) } catch (error) { fail(error) }
  }

  try {
    timeout = setTimeout(fail, 1800)
    for (const blob of shortAudioClips(buffer)) {
      const media = new Audio()
      const url = URL.createObjectURL(blob)
      const part = { media, url }
      parts.push(part)
      media.preload = 'auto'
      media.onerror = fail
      media.onloadedmetadata = () => {
        if (!(media.duration > 0 && media.duration < 5)) return fail()
        part.ready = true
        if (part === parts[index]) play()
      }
      media.src = url
    }
  } catch (error) { queueMicrotask(() => fail(error)) }
  return stop
}
