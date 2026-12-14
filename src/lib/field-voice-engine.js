import voiceUrl from './voice/field-voice.wasm?url'
import { createNeuralCoach } from './voice/neural-coach.js'
import { fetchVoicePack } from './voice-pack-cache.js'

// Only explicit opt-in loads the dictionary. An unrecognized instruction, a
// failed MP3 decode or a missing pack can use the local synthesizer instead.
export async function createVoiceEngine(context) {
  let closed = false
  let fallback
  const neural = await createNeuralCoach(context).catch(() => null)
  const local = () => fallback ??= createFliteEngine()
  if (!neural) await local()

  async function synthesize(text) {
    if (closed) throw new Error('Voice unavailable')
    const clip = await neural?.(text).catch(() => null)
    if (closed) throw new Error('Voice unavailable')
    const speech = clip || await local().then(engine => engine.synthesize(text))
    const source = clip ? 'neural' : 'flite'
    // Keep attribution attached through gain adjustment and Web Audio copies.
    Object.defineProperty(speech.samples, 'coachPhrase', { value: { text, source } })
    return { ...speech, source }
  }

  function dispose() {
    if (closed) return
    closed = true
    fallback?.then(engine => engine.dispose(), () => {})
  }

  return { synthesize, dispose }
}

function createFliteEngine() {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./field-voice-worker.js', import.meta.url), { type: 'module' })
    const pending = new Map()
    let nextId = 0
    let closed = false

    function dispose() {
      if (closed) return
      closed = true
      clearTimeout(timeout)
      worker.terminate()
      const error = new Error('Voice unavailable')
      reject(error)
      for (const request of pending.values()) request.reject(error)
      pending.clear()
    }

    // A suspended browser can drop a worker without delivering an error.
    // Bound the lifetime even if the host has already abandoned setup.
    const timeout = setTimeout(dispose, 30000)
    worker.onerror = dispose
    worker.onmessageerror = dispose
    worker.onmessage = ({ data }) => {
      if (data.failed) return dispose()
      if (data.ready) {
        clearTimeout(timeout)
        resolve({ synthesize, dispose })
        return
      }
      const request = pending.get(data.id)
      if (!request) return
      pending.delete(data.id)
      if (data.error) request.reject(new Error('Unable to speak this cue'))
      else request.resolve({ samples: data.samples, sampleRate: data.sampleRate })
    }

    // Window Cache Storage remains available across reloads on mobile WebKit.
    // Transfer ownership to the worker; only the worker may compile the model.
    fetchVoicePack(voiceUrl).then(response => response.arrayBuffer()).then(binary => {
      if (!closed) worker.postMessage({ binary }, [binary])
    }).catch(dispose)

    function synthesize(text) {
      if (closed) return Promise.reject(new Error('Voice unavailable'))
      return new Promise((resolve, reject) => {
        const id = ++nextId
        pending.set(id, { resolve, reject })
        try { worker.postMessage({ id, text }) }
        catch { dispose() }
      })
    }
  })
}
