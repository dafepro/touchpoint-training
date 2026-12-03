import { loadFlite } from './voice/flite.js'

self.onmessage = async ({ data: { binary } }) => {
  try {
    const synthesize = await loadFlite(binary)
    self.onmessage = ({ data: { id, text } }) => {
      try {
        const { samples, sampleRate } = synthesize(text)
        self.postMessage({ id, samples, sampleRate }, [samples.buffer])
      } catch {
        self.postMessage({ id, error: true })
      }
    }
    self.postMessage({ ready: true })
  } catch {
    self.postMessage({ failed: true })
  }
}
