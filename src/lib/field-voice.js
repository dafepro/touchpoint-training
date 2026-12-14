import { createVoiceEngine } from './field-voice-engine.js'
import { cueBuffer, cueDuration, levelVoice } from './voice/cue-sound.js'

const maxClips = 24

// Request a brief mix over other audio only while this cue is playing.
// Some phones expose the session but reject individual session types.
function requestCueMix(solo) {
  try {
    const session = navigator.audioSession
    const previous = session?.type
    if (previous !== 'auto' && previous !== 'ambient') return
    const requested = solo ? 'transient-solo' : 'transient'
    session.type = requested
    return () => {
      try {
        if (session.type === requested) session.type = previous
      } catch { /* The browser may have taken ownership during an interruption. */ }
    }
  } catch { /* Speech also works without audio session support. */ }
}

export function createFieldVoice({ onInterrupted } = {}) {
  let context, engine, source, restoreMix
  let disposed = false
  let ready = false
  let generation = 0
  const clips = new Map()

  function releaseMix() {
    restoreMix?.()
    restoreMix = null
  }

  function cancel() {
    generation++
    if (source) {
      source.onended = null
      source.stop()
      source.disconnect()
      source = null
    }
    releaseMix()
  }

  function dispose() {
    disposed = true
    ready = false
    cancel()
    clips.clear()
    engine?.dispose()
    engine = null
    if (context) {
      context.onstatechange = null
      context.close().catch(() => {})
      context = null
    }
  }

  async function enable() {
    const Audio = window.AudioContext || window.webkitAudioContext
    if (!Audio || disposed || context) throw new Error('Voice unavailable')
    context = new Audio()
    // Unlock Web Audio in the tap handler, before loading the optional voice.
    let timeout
    try {
      const unlock = context.resume()
      const loaded = createVoiceEngine().then((result) => {
        if (disposed) result.dispose()
        else engine = result
      })
      await Promise.race([
        Promise.all([unlock, loaded]),
        new Promise((_, reject) => {
          timeout = setTimeout(() => reject(new Error('Voice setup timed out')), 20000)
        })
      ])
      if (disposed || context?.state !== 'running') throw new Error('Voice interrupted')
      ready = true
      context.onstatechange = () => {
        if (ready && context.state !== 'running') {
          ready = false
          cancel()
          onInterrupted?.()
        }
      }
    } catch (error) {
      dispose()
      throw error
    } finally {
      clearTimeout(timeout)
    }
  }

  function clip(text) {
    if (!ready) return Promise.reject(new Error('Voice unavailable'))
    const cached = clips.get(text)
    if (cached) return cached
    const pending = engine.synthesize(text).then(levelVoice)
    clips.set(text, pending)
    if (clips.size > maxClips) clips.delete(clips.keys().next().value)
    pending.catch(() => {
      if (clips.get(text) === pending) clips.delete(text)
    })
    return pending
  }

  async function speak(text, onEnded, { sound, maxSeconds = Infinity, shortText, solo = false } = {}) {
    cancel()
    const requested = generation
    const deadline = performance.now() + maxSeconds * 1000
    const fits = speech => cueDuration(speech, sound) * 1000 <= deadline - performance.now()
    // Leave a clean gap before the next countdown tick. Even a short prompt
    // can arrive too late on a busy phone.
    let speech
    for (const line of [text, shortText]) {
      if (!line || !fits(null)) continue
      try {
        speech = await clip(line)
      } catch (error) {
        if (requested !== generation || disposed) return
        throw error
      }
      if (requested !== generation || disposed) return
      if (fits(speech)) break
      speech = null
    }
    if (!ready || context.state !== 'running') throw new Error('Voice interrupted')
    if (!speech && (!sound || !fits(null))) {
      onEnded?.()
      return
    }
    const node = context.createBufferSource()
    node.buffer = cueBuffer(context, speech, sound)
    node.connect(context.destination)
    node.onended = () => {
      node.disconnect()
      if (source === node) {
        source = null
        releaseMix()
        onEnded?.()
      }
    }
    restoreMix = requestCueMix(solo)
    try {
      node.start()
      source = node
    } catch (error) {
      node.disconnect()
      releaseMix()
      throw error
    }
  }

  function prime(texts) {
    for (const text of texts) clip(text).catch(() => {})
  }

  return { enable, speak, prime, cancel, dispose }
}
