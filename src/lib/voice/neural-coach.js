import { loadVoicePhrases } from '../voice-pack-cache.js'

// A failed import() is sticky in Chromium. A short-lived worker lets a new
// opt-in retry the same hashed URL, and parses the clips off the main thread.
function load() {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./neural-phrases-worker.js', import.meta.url), { type: 'module' })
    const timeout = setTimeout(fail, 16000)
    function close() {
      clearTimeout(timeout)
      worker.terminate()
    }
    function fail(event) {
      event?.preventDefault?.()
      close()
      reject(new Error('Voice dictionary unavailable'))
    }
    worker.onerror = worker.onmessageerror = fail
    worker.onmessage = ({ data }) => {
      close()
      resolve(data)
    }
  })
}

export async function createNeuralCoach(context) {
  if (!context?.decodeAudioData) return null
  // The revision covers only public clips. Never persist custom instructions.
  const phrases = import.meta.env.PROD
    ? await loadVoicePhrases(`/assets/neural-phrases-${__VOICE_PHRASES_REVISION__}.json`, load)
    : await load()
  return text => decodePhrase(context, phrases, text)
}

export async function decodePhrase(context, phrases, text) {
  if (!Object.hasOwn(phrases, text)) return null
  const encoded = phrases[text]
  const bytes = Uint8Array.fromBase64
    ? Uint8Array.fromBase64(encoded)
    : Uint8Array.from(atob(encoded), char => char.charCodeAt(0))
  const audio = await context.decodeAudioData(bytes.buffer)
  const pcm = audio.getChannelData(0)
  // Decoder padding varies by phone. Retain a small margin around speech so
  // the countdown lands on the tick and the onset of each word stays intact.
  let start = 0, end = pcm.length
  while (start < end && Math.abs(pcm[start]) < 0.002) start++
  while (end > start && Math.abs(pcm[end - 1]) < 0.002) end--
  if (start === end) return null
  const margin = Math.round(audio.sampleRate * 0.025)
  const samples = pcm.subarray(Math.max(0, start - margin), end + margin)
  return { samples, sampleRate: audio.sampleRate }
}
