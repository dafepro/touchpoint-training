import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createFieldVoice } from './field-voice.js'
import { createVoiceEngine } from './field-voice-engine.js'

vi.mock('./field-voice-engine.js', () => ({ createVoiceEngine: vi.fn() }))

const pcm = { samples: Float32Array.of(0, 0.5, -0.5), sampleRate: 16000 }
let audio, synth, played

beforeEach(() => {
  played = []
  synth = { synthesize: vi.fn(async () => pcm), dispose: vi.fn() }
  createVoiceEngine.mockResolvedValue(synth)
  audio = {
    state: 'running', resume: vi.fn(async () => {}), close: vi.fn(async () => {}), destination: {},
    createBuffer: () => ({ copyToChannel: vi.fn() }),
    createBufferSource: () => {
      const node = { start: vi.fn(), stop: vi.fn(), disconnect: vi.fn(), connect: vi.fn() }
      played.push(node)
      return node
    }
  }
  vi.stubGlobal('window', { AudioContext: class { constructor() { return audio } } })
})
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers() })

it('unlocks in the gesture and plays the newest requested cue only', async () => {
  const voice = createFieldVoice()
  const setup = voice.enable()
  expect(audio.resume).toHaveBeenCalledOnce()
  await setup
  let finish
  synth.synthesize.mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
  const old = voice.speak('Start the set')
  await voice.speak('Three')
  finish(pcm)
  await old
  expect(played).toHaveLength(1)
  expect(played[0].start).toHaveBeenCalledOnce()
  await voice.speak('Three')
  expect(synth.synthesize).toHaveBeenCalledTimes(2)
  expect(played[0].stop).toHaveBeenCalledOnce()
  voice.cancel()
  expect(played[1].stop).toHaveBeenCalledOnce()
  voice.dispose()
})

it('stops immediately on interruption and never restarts by itself', async () => {
  const interrupted = vi.fn()
  const voice = createFieldVoice({ onInterrupted: interrupted })
  await voice.enable()
  await voice.speak('Rest')
  audio.state = 'interrupted'
  audio.onstatechange()
  expect(interrupted).toHaveBeenCalledOnce()
  expect(played[0].stop).toHaveBeenCalledOnce()
  audio.state = 'running'
  audio.onstatechange()
  await expect(voice.speak('Next set')).rejects.toThrow()
  expect(played).toHaveLength(1)
  voice.dispose()
})

it('discards a late worker when setup times out', async () => {
  vi.useFakeTimers()
  let finish
  createVoiceEngine.mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
  const voice = createFieldVoice()
  const failed = expect(voice.enable()).rejects.toThrow('timed out')
  await vi.advanceTimersByTimeAsync(20000)
  await failed
  finish(synth)
  await Promise.resolve()
  expect(synth.dispose).toHaveBeenCalledOnce()
  expect(audio.close).toHaveBeenCalledOnce()
})
