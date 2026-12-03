import { createVoiceEngine } from './field-voice-engine.js'

const maxClips = 24

export function createFieldVoice({ onInterrupted } = {}) {
  let context, engine, source
  let disposed = false
  let ready = false
  let generation = 0
  const clips = new Map()

  function cancel() {
    generation++
    if (source) {
      source.onended = null
      source.stop()
      source.disconnect()
      source = null
    }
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
    const audio = context
    const pending = engine.synthesize(text).then(({ samples, sampleRate }) => {
      if (disposed) throw new Error('Voice closed')
      const buffer = audio.createBuffer(1, samples.length, sampleRate)
      buffer.copyToChannel(samples, 0)
      return buffer
    })
    clips.set(text, pending)
    if (clips.size > maxClips) clips.delete(clips.keys().next().value)
    pending.catch(() => {
      if (clips.get(text) === pending) clips.delete(text)
    })
    return pending
  }

  async function speak(text, onEnded) {
    cancel()
    const requested = generation
    const buffer = await clip(text)
    if (requested !== generation || disposed) return
    if (context.state !== 'running') throw new Error('Voice interrupted')
    const node = context.createBufferSource()
    node.buffer = buffer
    node.connect(context.destination)
    node.onended = () => {
      node.disconnect()
      if (source === node) {
        source = null
        onEnded?.()
      }
    }
    source = node
    node.start()
  }

  function prime(texts) {
    for (const text of texts) clip(text).catch(() => {})
  }

  return { enable, speak, prime, cancel, dispose }
}
