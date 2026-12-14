import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createVoiceEngine } from './field-voice-engine.js'

const voiceFetch = vi.fn()
const terminate = vi.fn()
const dictionary = vi.fn()
const context = {
  decodeAudioData: vi.fn(async () => ({
    sampleRate: 24000,
    getChannelData: () => new Float32Array(2400).fill(0.3, 800, 1600)
  }))
}

beforeEach(() => {
  vi.stubGlobal('fetch', voiceFetch.mockImplementation(async () => new Response('wasm')))
  dictionary.mockImplementation(worker => worker.onmessage({ data: { 'Go!': 'AQID' } }))
  vi.stubGlobal('Worker', class {
    constructor(url) {
      if (String(url).includes('neural-phrases')) queueMicrotask(() => dictionary(this))
    }
    terminate = terminate
    postMessage({ binary, id }) {
      const data = binary
        ? { ready: true }
        : { id, samples: Float32Array.of(0.4), sampleRate: 16000 }
      queueMicrotask(() => this.onmessage({ data }))
    }
  })
})
afterEach(() => vi.unstubAllGlobals())

it('decodes only the requested local line and drops padding without fetching Flite', async () => {
  const engine = await createVoiceEngine(context)
  expect(context.decodeAudioData).not.toHaveBeenCalled()
  const clip = await engine.synthesize('Go!')
  expect(clip).toMatchObject({ source: 'neural', sampleRate: 24000 })
  expect(clip.samples).toHaveLength(2000)
  expect(clip.samples.coachPhrase).toEqual({ text: 'Go!', source: 'neural' })
  expect(new Uint8Array(context.decodeAudioData.mock.calls[0][0])).toEqual(Uint8Array.of(1, 2, 3))
  expect(voiceFetch).not.toHaveBeenCalled()
  engine.dispose()
  await expect(engine.synthesize('Go!')).rejects.toThrow('Voice unavailable')
})

it('shares one fallback worker across missing and unplayable lines and returns to neural when possible', async () => {
  const engine = await createVoiceEngine(context)
  context.decodeAudioData.mockRejectedValueOnce(new Error('unreadable MP3'))
  const clips = await Promise.all(['Go!', 'A private drill.', 'constructor'].map(engine.synthesize))
  expect(clips.map(clip => clip.source)).toEqual(['flite', 'flite', 'flite'])
  expect(voiceFetch).toHaveBeenCalledTimes(1)
  expect(voiceFetch.mock.calls[0][0]).toContain('.wasm')
  expect(await engine.synthesize('Go!')).toMatchObject({ source: 'neural' })
  engine.dispose()
  await Promise.resolve()
  expect(terminate).toHaveBeenCalledTimes(2)
})

it('retrieves fresh neural phrases after an earlier download failed', async () => {
  dictionary.mockImplementationOnce(worker => worker.onerror())
  const first = await createVoiceEngine(context)
  expect(await first.synthesize('Go!')).toMatchObject({ source: 'flite' })
  first.dispose()
  const second = await createVoiceEngine(context)
  expect(await second.synthesize('Go!')).toMatchObject({ source: 'neural' })
  expect(dictionary).toHaveBeenCalledTimes(2)
  expect(voiceFetch).toHaveBeenCalledOnce()
  second.dispose()
})

it('can retry after a failed fallback download on a fresh opt-in', async () => {
  voiceFetch.mockRejectedValueOnce(new Error('offline'))
  const first = await createVoiceEngine(context)
  await expect(first.synthesize('New instructions.')).rejects.toThrow('Voice unavailable')
  first.dispose()
  const next = await createVoiceEngine(context)
  expect(await next.synthesize('New instructions.')).toMatchObject({ source: 'flite' })
  expect(voiceFetch).toHaveBeenCalledTimes(2)
  next.dispose()
})
