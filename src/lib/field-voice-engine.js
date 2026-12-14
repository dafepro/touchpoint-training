import { loadVoicePack } from './voice-pack-cache.js'

// A single inference at a time keeps peak memory bounded and leaves the main
// thread free for touches, timers and playback. Upcoming lines yield to speech
// the user needs now. No clips or player input go into persistent storage.
export async function createVoiceEngine(signal) {
  const files = await loadVoicePack(signal)
  signal?.throwIfAborted()
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./field-voice-worker.js', import.meta.url), { type: 'module' })
    let closed = false, nextId = 0, current, timeout
    const queue = []
    function dispose() {
      if (closed) return
      closed = true
      signal?.removeEventListener('abort', dispose)
      clearTimeout(timeout)
      worker.terminate()
      const error = new Error('Voice unavailable')
      reject(error)
      current?.reject(error)
      for (const item of queue.splice(0)) item.reject(error)
      current = null
    }
    function next() {
      if (closed || current || !queue.length) return
      current = queue.shift()
      const { id, text, voice } = current
      timeout = setTimeout(dispose, 45000)
      try { worker.postMessage({ id, text, voice }) } catch { dispose() }
    }
    function synthesize(text, voice, upcoming = false) {
      if (closed) return Promise.reject(new Error('Voice unavailable'))
      return new Promise((resolve, reject) => {
        const task = { id: ++nextId, text, voice, resolve, reject }
        if (upcoming) queue.push(task)
        else queue.unshift(task)
        next()
      })
    }
    function prioritize(text, voice) {
      const pos = queue.findIndex(item => item.text === text && item.voice === voice)
      if (pos > 0) queue.unshift(queue.splice(pos, 1)[0])
    }
    function clearQueue() {
      for (const item of queue.splice(0)) item.reject(new Error('Cue cancelled'))
    }
    worker.onerror = worker.onmessageerror = dispose
    worker.onmessage = ({ data }) => {
      if (closed) return
      if (data.failed) return dispose()
      if (data.ready) {
        clearTimeout(timeout)
        return resolve({ synthesize, prioritize, clearQueue, dispose })
      }
      if (!current || data.id !== current.id) return dispose()
      clearTimeout(timeout)
      const { text, voice, resolve: complete, reject: fail } = current
      current = null
      if (data.error || !data.samples?.length) fail(new Error('Unable to speak this cue'))
      else {
        Object.defineProperty(data.samples, 'coachPhrase', { value: { text, source: 'kitten', voice } })
        complete({ samples: data.samples, sampleRate: data.sampleRate, source: 'kitten', voice })
      }
      next()
    }
    timeout = setTimeout(dispose, 30000)
    signal?.addEventListener('abort', dispose, { once: true })
    try { worker.postMessage({ files }, Object.values(files)) } catch { dispose() }
  })
}
