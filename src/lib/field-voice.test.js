import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createFieldVoice } from './field-voice.js'
import { createVoiceEngine } from './field-voice-engine.js'

vi.mock('./field-voice-engine.js', () => ({ createVoiceEngine: vi.fn() }))

const pcm = (seconds = 0.5) => ({ samples: new Float32Array(seconds * 16000).fill(0.25), sampleRate: 16000 })
let audio, synth, played

beforeEach(() => {
  played = []
  synth = { clearQueue: vi.fn(), synthesize: vi.fn(async () => pcm()), dispose: vi.fn() }
  createVoiceEngine.mockResolvedValue(synth)
  audio = {
    state: 'running', resume: vi.fn(async () => {}), close: vi.fn(async () => {}), destination: {},
    createBuffer: (_, length, rate) => {
      const data = new Float32Array(length)
      return {
        duration: length / rate,
        copyToChannel: vi.fn((samples, channel, offset) => data.set(samples, offset)),
        getChannelData: () => data
      }
    },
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
  const stale = vi.fn()
  const heard = vi.fn(() => expect(played[0].start).toHaveBeenCalledOnce())
  const old = voice.speak('Start the set', null, { onPlay: stale })
  expect(stale).not.toHaveBeenCalled()
  await voice.speak('Three', null, { onPlay: heard })
  finish(pcm())
  await old
  expect(heard).toHaveBeenCalledOnce()
  expect(stale).not.toHaveBeenCalled()
  expect(played).toHaveLength(1)
  expect(played[0].start).toHaveBeenCalledOnce()
  await voice.speak('Three')
  expect(synth.synthesize).toHaveBeenCalledTimes(2)
  expect(played[0].stop).toHaveBeenCalledOnce()
  voice.cancel()
  expect(played[1].stop).toHaveBeenCalledOnce()
  voice.dispose()
})

it('switches silently, regenerates cached instructions and ignores the prior voice in flight', async () => {
  const voice = createFieldVoice()
  await voice.enable()
  const intro = 'Use quick soft touches around the second cone.'
  expect(await voice.prime([intro])).toBe(true)
  expect(synth.synthesize).toHaveBeenCalledWith(intro, 'max', true)
  let finish
  synth.synthesize.mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
  const old = voice.speak('Left foot.')
  voice.setVoice('serena')
  expect(synth.clearQueue).toHaveBeenCalledOnce()
  finish(pcm())
  await old
  expect(played).toHaveLength(0)
  await voice.speak(intro)
  expect(synth.synthesize).toHaveBeenLastCalledWith(intro, 'serena', false)
  voice.setVoice('danny')
  expect(played[0].stop).toHaveBeenCalledOnce()
  expect(played).toHaveLength(1)
  voice.dispose()
})

it('plays a shorter cue or just the signal when a countdown is close', async () => {
  const voice = createFieldVoice()
  await voice.enable()
  synth.synthesize.mockResolvedValueOnce(pcm(4))
  const options = { sound: 'start', shortText: 'Go!', maxSeconds: 1 }
  await voice.speak('Left foot. Keep the ball close.', null, options)
  expect(synth.synthesize).toHaveBeenLastCalledWith('Go!', 'max', false)
  expect(played[0].buffer.duration).toBeCloseTo(0.62)
  expect(played[0].buffer.getChannelData(0).at(-1)).toBeCloseTo(0.14)

  await voice.speak('Left foot. Keep the ball close.', null, { ...options, maxSeconds: 0.4 })
  expect(played[1].buffer.copyToChannel).not.toHaveBeenCalled()
  expect(played[1].buffer.duration).toBeLessThan(0.4)
  expect(played[1].buffer.getChannelData(0).some(sample => Math.abs(sample) > 0.05)).toBe(true)
  voice.dispose()
})

it('charges synthesis time to the deadline and drops a late cue entirely', async () => {
  vi.useFakeTimers()
  const voice = createFieldVoice()
  await voice.enable()
  const finished = vi.fn()
  synth.synthesize.mockImplementationOnce(async () => {
    await vi.advanceTimersByTimeAsync(900)
    return pcm()
  })
  await voice.speak('Rest for a second.', finished, { sound: 'rest', maxSeconds: 1, shortText: 'Rest.' })
  expect(synth.synthesize).toHaveBeenCalledOnce()
  expect(played).toHaveLength(0)
  expect(finished).toHaveBeenCalledOnce()
  voice.dispose()
})

it('mixes one brief signal with the words and releases audio focus when stopped or finished', async () => {
  const audioSession = { type: 'auto' }
  vi.stubGlobal('navigator', { audioSession })
  const voice = createFieldVoice()
  await voice.enable()
  const finished = vi.fn()
  await voice.speak('Go!', finished, { sound: 'start', solo: false })
  expect(audioSession.type).toBe('transient')
  expect(played).toHaveLength(1)
  await voice.speak('Rest.', finished, { sound: 'rest', solo: true })
  expect(played[0].stop).toHaveBeenCalledOnce()
  expect(played[0].onended).toBeNull()
  expect(audioSession.type).toBe('transient-solo')
  played[1].onended()
  expect(audioSession.type).toBe('auto')
  expect(finished).toHaveBeenCalledOnce()
  await voice.speak('Full time!', finished, { sound: 'finish' })
  const tones = played.map(node => node.buffer.getChannelData(0).slice(0, 1600))
  expect(tones[0]).not.toEqual(tones[1])
  expect(tones[0]).not.toEqual(tones[2])
  voice.cancel()
  expect(audioSession.type).toBe('auto')
  expect(finished).toHaveBeenCalledOnce()
  voice.dispose()
})

it('respects session changes made by another player and handles a read-only browser session', async () => {
  const audioSession = { type: 'ambient' }
  vi.stubGlobal('navigator', { audioSession })
  const voice = createFieldVoice()
  await voice.enable()
  await voice.speak('Three.')
  audioSession.type = 'playback'
  voice.cancel()
  expect(audioSession.type).toBe('playback')
  audioSession.type = 'auto'
  Object.freeze(audioSession)
  await voice.speak('Two.', null, { solo: true })
  expect(played[1].start).toHaveBeenCalledOnce()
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
  await vi.advanceTimersByTimeAsync(120000)
  await failed
  finish(synth)
  await Promise.resolve()
  expect(synth.dispose).toHaveBeenCalledOnce()
  expect(audio.close).toHaveBeenCalledOnce()
})

it('requests one pause from the first word through Go, never during download or synthesis', async () => {
  vi.useFakeTimers()
  const changes = []
  let type = 'ambient'
  vi.stubGlobal('navigator', { audioSession: {
    get type() { return type },
    set type(value) { changes.push(value); type = value }
  } })
  const voice = createFieldVoice()
  await voice.enable()
  const count = ['Three.', 'Two.', 'One.', 'Go!']
  await voice.prime(count)
  const generated = Promise.withResolvers()
  synth.synthesize.mockReturnValueOnce(generated.promise)
  const briefing = voice.speak('Soft touches.', null, { continuing: true })
  expect(changes).toEqual([])
  generated.resolve(pcm())
  await briefing
  for (const text of count) {
    expect(changes).toEqual(['transient-solo'])
    played.at(-1).onended()
    await vi.advanceTimersByTimeAsync(550)
    expect(type).toBe('transient-solo')
    await voice.speak(text, null, { continuing: text !== 'Go!' })
  }
  played.at(-1).onended()
  expect(changes).toEqual(['transient-solo', 'ambient'])
  voice.dispose()
})

it('gives music back on pause, interruption, slow preparation, disposal and start failure', async () => {
  vi.useFakeTimers()
  const audioSession = { type: 'auto' }
  vi.stubGlobal('navigator', { audioSession })
  const voice = createFieldVoice()
  await voice.enable()
  const play = () => voice.speak('Three.', null, { continuing: true })
  await play()
  voice.cancel()
  expect(audioSession.type).toBe('auto')
  await play()
  played.at(-1).onended()
  await vi.advanceTimersByTimeAsync(1300)
  expect(audioSession.type).toBe('auto')
  const original = audio.createBufferSource
  audio.createBufferSource = () => ({ ...original(), start() { throw new Error('failed') } })
  await expect(play()).rejects.toThrow('failed')
  expect(audioSession.type).toBe('auto')
  audio.createBufferSource = original
  await play()
  audio.state = 'suspended'
  audio.onstatechange()
  expect(audioSession.type).toBe('auto')
  voice.dispose()
  audio.state = 'running'
  const another = createFieldVoice()
  await another.enable()
  await another.speak('Go!')
  another.dispose()
  expect(audioSession.type).toBe('auto')
})

it.each(['ignored', 'throws'])('tries a temporary mix if a pause request is %s', async failure => {
  let type = 'auto'
  vi.stubGlobal('navigator', { audioSession: {
    get type() { return type },
    set type(value) {
      if (value !== 'transient-solo') type = value
      else if (failure === 'throws') throw new Error('unsupported')
    }
  } })
  const voice = createFieldVoice()
  await voice.enable()
  await voice.speak('One.')
  expect(type).toBe('transient')
  played[0].onended()
  expect(type).toBe('auto')
  voice.dispose()
})
