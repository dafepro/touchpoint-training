import * as ort from 'onnxruntime-web/wasm'
import { phonemize } from 'phonemizer'
import { createKittenSynth } from './voice/kitten-synthesis.js'

// The UI transfers verified bytes. This worker never fetches models or sends
// player-written instructions anywhere. One CPU thread also works without COOP.
self.onmessage = async ({ data: { files } }) => {
  try {
    ort.env.wasm.numThreads = 1
    ort.env.wasm.wasmBinary = files.runtime
    ort.env.logLevel = 'error'
    const { synthesize } = await createKittenSynth({
      ort, phonemize, model: new Uint8Array(files.english),
      voices: {
        max: new Float32Array(files.max),
        danny: new Float32Array(files.danny),
        serena: new Float32Array(files.serena)
      }
    })
    self.onmessage = async ({ data: { id, text, voice } }) => {
      try {
        const { samples, sampleRate } = await synthesize(text, voice)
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
