import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createVoiceEngine } from './field-voice-engine.js'
import { loadVoicePack } from './voice-pack-cache.js'

vi.mock('./voice-pack-cache.js', () => ({ loadVoicePack: vi.fn() }))

let controller, files, worker, started

beforeEach(() => {
  vi.useFakeTimers()
  controller = new AbortController()
  files = Object.fromEntries(['runtime', 'english', 'max', 'serena', 'danny'].map(key => [key, new ArrayBuffer(4)]))
  loadVoicePack.mockResolvedValue(files)
  worker = null
  started = Promise.withResolvers()
  vi.stubGlobal('Worker', class {
    postMessage = vi.fn()
    terminate = vi.fn()
    constructor() {
      worker = this
      started.resolve()
    }
    reply(data) { this.onmessage({ data }) }
    finish() {
      const { id } = this.postMessage.mock.lastCall[0]
      this.reply({ id, samples: Float32Array.of(0.25), sampleRate: 24000 })
    }
  })
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

async function ready() {
  const pending = createVoiceEngine(controller.signal)
  await started.promise
  worker.reply({ ready: true })
  return pending
}

it('transfers the verified pack once, then identifies each dynamic line and its voice', async () => {
  const engine = await ready()
  expect(loadVoicePack).toHaveBeenCalledExactlyOnceWith(controller.signal)
  expect(worker.postMessage).toHaveBeenCalledExactlyOnceWith({ files }, Object.values(files))
  const line = 'Take five touches with your left foot.'
  const pending = engine.synthesize(line, 'danny')
  expect(worker.postMessage).toHaveBeenLastCalledWith({ id: 1, text: line, voice: 'danny' })
  worker.finish()
  const clip = await pending
  expect(clip).toMatchObject({ source: 'kitten', sampleRate: 24000, voice: 'danny' })
  expect(clip.samples.coachPhrase).toEqual({ text: line, source: 'kitten', voice: 'danny' })
  expect(Array.from(clip.samples)).toEqual([0.25])
  engine.dispose()
  await expect(engine.synthesize(line, 'danny')).rejects.toThrow('Voice unavailable')
})

it('serializes inference, promoting live speech and the matching prefetched voice ahead of hints', async () => {
  const engine = await ready()
  const clips = [
    engine.synthesize('In progress', 'max', true),
    engine.synthesize('Rest', 'max', true),
    engine.synthesize('Go!', 'max', true),
    engine.synthesize('Go!', 'serena', true),
    engine.synthesize('Three.', 'serena')
  ]
  expect(worker.postMessage).toHaveBeenCalledTimes(2) // pack and one active cue
  worker.finish()
  expect(worker.postMessage.mock.lastCall[0].text).toBe('Three.')
  engine.prioritize('Go!', 'serena')
  for (const id of [4, 2, 3]) {
    worker.finish()
    expect(worker.postMessage.mock.lastCall[0].id).toBe(id)
  }
  worker.finish()
  const results = await Promise.all(clips)
  expect(results.map(c => c.samples.coachPhrase.text)).toEqual(['In progress', 'Rest', 'Go!', 'Go!', 'Three.'])
  expect(worker.postMessage).toHaveBeenCalledTimes(6)
  engine.dispose()
})

it('clears queued hints when changing voice and lets active inference drain before the new voice', async () => {
  const engine = await ready()
  const current = engine.synthesize('Set one', 'max')
  const dropped = ['Two.', 'One.'].map(text => engine.synthesize(text, 'max', true))
  engine.clearQueue()
  for (const clip of dropped) await expect(clip).rejects.toThrow('Cue cancelled')
  const next = engine.synthesize('Set one', 'serena')
  worker.finish()
  await expect(current).resolves.toMatchObject({ voice: 'max' })
  expect(worker.postMessage).toHaveBeenCalledTimes(3)
  expect(worker.postMessage.mock.lastCall[0].voice).toBe('serena')
  worker.finish()
  await expect(next).resolves.toMatchObject({ voice: 'serena' })
  engine.dispose()
})

it('skips a failed or empty cue without losing the next line', async () => {
  const engine = await ready()
  const error = engine.synthesize('Unreadable', 'danny')
  const empty = engine.synthesize('Silent', 'danny', true)
  const next = engine.synthesize('Go!', 'danny', true)
  worker.reply({ id: 1, error: true })
  await expect(error).rejects.toThrow('Unable to speak this cue')
  worker.reply({ id: 2, samples: new Float32Array() })
  await expect(empty).rejects.toThrow('Unable to speak this cue')
  worker.finish()
  await expect(next).resolves.toMatchObject({ voice: 'danny' })
  engine.dispose()
})

it('does not create a worker if the player leaves during the pack download', async () => {
  const pending = createVoiceEngine(controller.signal)
  controller.abort()
  await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
  expect(worker).toBeNull()
  expect(vi.getTimerCount()).toBe(0)
})

it.each([
  ['abort', () => controller.abort()],
  ['failure', () => worker.reply({ failed: true })],
  ['timeout', () => vi.advanceTimersByTime(30000)]
])('rejects worker setup on %s and ignores late readiness', async (_, interrupt) => {
  const pending = createVoiceEngine(controller.signal)
  await started.promise
  interrupt()
  worker.reply({ ready: true })
  await expect(pending).rejects.toThrow('Voice unavailable')
  expect(worker.terminate).toHaveBeenCalledOnce()
  expect(vi.getTimerCount()).toBe(0)
})

it.each([
  ['abort', () => controller.abort()],
  ['timeout', () => vi.advanceTimersByTime(45000)],
  ['wrong ID', () => worker.reply({ id: 2, samples: Float32Array.of(1) })],
  ['error', () => worker.onerror()],
  ['message error', () => worker.onmessageerror()]
])('rejects active and queued work exactly once on %s', async (_, interrupt) => {
  const engine = await ready()
  const active = engine.synthesize('Three.', 'max')
  const queued = engine.synthesize('Two.', 'max', true)
  interrupt()
  worker.finish()
  for (const cue of [active, queued]) await expect(cue).rejects.toThrow('Voice unavailable')
  engine.dispose()
  expect(worker.terminate).toHaveBeenCalledOnce()
  expect(worker.postMessage).toHaveBeenCalledTimes(2)
  expect(vi.getTimerCount()).toBe(0)
})

it('closes an unreachable worker immediately if dispatch throws', async () => {
  const engine = await ready()
  worker.postMessage.mockImplementationOnce(() => { throw new Error('Worker terminated') })
  await expect(engine.synthesize('Go!', 'serena')).rejects.toThrow('Voice unavailable')
  expect(worker.terminate).toHaveBeenCalledOnce()
  expect(vi.getTimerCount()).toBe(0)
})

it('starts a fresh timeout for each inference, including a cue that waited in the queue', async () => {
  const engine = await ready()
  const first = engine.synthesize('Briefing', 'max')
  const second = engine.synthesize('Three.', 'max', true)
  for (const cue of [first, second]) {
    vi.advanceTimersByTime(44000)
    worker.finish()
    await expect(cue).resolves.toMatchObject({ source: 'kitten' })
  }
  expect(vi.getTimerCount()).toBe(0)
  engine.dispose()
})
