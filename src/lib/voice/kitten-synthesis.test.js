import { describe, expect, it, vi } from 'vitest'
import { createKittenSynth } from './kitten-synthesis.js'
import vocab from './kitten-vocab.json'

const symbols = Object.fromEntries(Object.entries(vocab).map(([key, id]) => [id, key]))
const voices = Object.fromEntries(['max', 'danny', 'serena'].map((name, i) =>
  [name, new Float32Array(510 * 256).fill((i + 1) / 10)]))

async function setup(phonemize = async words => [words]) {
  const tensors = []
  class Tensor {
    constructor(type, data, dims) {
      Object.assign(this, { type, data, dims, dispose: vi.fn() })
      tensors.push(this)
    }
  }
  const phrases = []
  const session = {
    release: vi.fn(),
    run: vi.fn(async ({ input_ids, style }) => {
      const ids = Array.from(input_ids.data, Number)
      expect(ids[0]).toBe(0)
      expect(ids.slice(-2)).toEqual([10, 0])
      expect(style.data.byteOffset).toBe((ids.length - 1) * 256 * 4)
      phrases.push(ids.slice(1, -2).map(id => symbols[id]).join(''))
      // Synthetic frames have one silent gap per word and a voice-specific
      // level. No browser audio APIs or binary models are needed in this test.
      const pcm = new Float32Array(ids.length * 1200)
      ids.forEach((id, i) => {
        if (id && id !== vocab[' ']) pcm.fill(style.data[0], i * 1200, (i + 1) * 1200)
      })
      return {
        waveform: new Tensor('float32', pcm, [pcm.length]),
        durations: new Tensor('int64', new BigInt64Array(ids.length).fill(2n), [ids.length])
      }
    })
  }
  const ort = { Tensor, InferenceSession: { create: async () => session } }
  const voice = await createKittenSynth({ ort, phonemize, model: new Uint8Array(), voices })
  return { ...voice, session, phrases, tensors }
}

describe('local Kitten speech', () => {
  it('keeps the spoken number, direction, vowel in four and sentence boundaries', async () => {
    const ipa = new Map([
      ['Set 2', 'sˈɛt tˈuː'], ['4 touches', 'fˈoːɹ tˈʌtʃᵻz'], ['right foot', 'ɹˈaɪt fˈʊt'],
      ['35 seconds', 'θˈɜːɾi fˈaɪv sˈɛkəndz']
    ])
    const { synthesize, phrases, tensors } = await setup(async (text, language) => {
      expect(language).toBe('en-us')
      return [ipa.get(text)]
    })
    const cue = await synthesize('Set 2. 4 touches, right foot. 35 seconds!', 'max')
    expect(phrases).toEqual(['sˈɛt tˈu. fˈɔɹ tˈʌʧɪz, ɹˈIt fˈʊt. θˈɜɹɾi fˈIv sˈɛkəndz!'])
    expect(cue.sampleRate).toBe(24000)
    expect(cue.samples).toBeInstanceOf(Float32Array)
    expect(tensors).toHaveLength(5)
    for (const tensor of tensors) expect(tensor.dispose).toHaveBeenCalledOnce()
  })

  it('pronounces the movement verb and expands rep counts in the spoken version', async () => {
    const phonemize = vi.fn(async () => ['ɔːltˈɜːnət fiːt'])
    const { synthesize, phrases } = await setup(phonemize)
    await synthesize('Alternate feet. 3 reps. Last rep!', 'serena')
    expect(phrases[0]).toContain('ˈɔltəɹnˌAt fit.')
    expect(phonemize.mock.calls.map(([words]) => words)).toEqual([
      'Alternate feet', '3 repetitions', 'Last repetition'
    ])
  })

  it('reads setup dimensions and ranges instead of treating them as multiplication or a score', async () => {
    const phonemize = vi.fn(async () => ['baɪ'])
    const { synthesize } = await setup(phonemize)
    await synthesize('2v2. Mark a 3 × 4 area. Keep 1-2 steps away.', 'danny')
    expect(phonemize.mock.calls.map(([words]) => words)).toEqual([
      '2 versus 2', 'Mark a 3 by 4 area', 'Keep 1 to 2 steps away'
    ])
  })

  it('separates four complete beats in one inference per voice, even after a transfer or gain adjustment', async () => {
    const { synthesize, session } = await setup()
    for (const name of Object.keys(voices)) {
      for (const text of ['Three.', 'Two.', 'One.', 'Go!']) {
        const { samples } = await synthesize(text, name)
        expect(samples.length / 24000).toBeLessThan(0.9)
        expect(samples.some(n => n === voices[name][0])).toBe(true)
        samples.fill(0)
        structuredClone(samples, { transfer: [samples.buffer] })
      }
    }
    const first = await synthesize('Go!', 'max')
    expect(first.samples.some(n => n === voices.max[0])).toBe(true)
    expect(session.run).toHaveBeenCalledTimes(3)
  })

  it('keeps a long movement sequence and final hold intact in bounded runs', async () => {
    const { synthesize, phrases } = await setup()
    const line = 'step in step out '.repeat(19) + 'hold. now rest.'
    const { samples } = await synthesize(line, 'danny')
    expect(phrases.length).toBeGreaterThan(1)
    expect(phrases.every(phrase => phrase.length <= 176)).toBe(true)
    expect(phrases.join(' ')).toBe(line)
    expect(samples.at(-1)).toBe(0)
  })

  it('rejects malformed, incomplete, or oversized cues without speaking a fragment', async () => {
    const { synthesize, session } = await setup()
    await expect(synthesize('left', 'constructor')).rejects.toThrow('Missing coach voice')
    await expect(synthesize('right. unsupported_thing.', 'max')).rejects.toThrow()
    await expect(synthesize('left. x'.repeat(100), 'max')).rejects.toThrow()
    await expect(synthesize('a'.repeat(177), 'max')).rejects.toThrow()
    expect(session.run).not.toHaveBeenCalled()
  })

  it('recovers one failed model run before returning the first instruction', async () => {
    const { synthesize, tensors, session, dispose } = await setup()
    session.run.mockRejectedValueOnce(new Error('Device unavailable'))
    const result = await synthesize('walk', 'max')
    expect(result.samples.some(n => n !== 0)).toBe(true)
    expect(session.run).toHaveBeenCalledTimes(2)
    for (const tensor of tensors) expect(tensor.dispose).toHaveBeenCalledOnce()
    await dispose()
  })

  it('retries only the failed part and shares one retry across a long instruction', async () => {
    const { synthesize, session, phrases } = await setup()
    const run = session.run.getMockImplementation()
    const fail = () => Promise.reject(new Error('No samples'))
    session.run.mockImplementationOnce(run).mockImplementationOnce(fail)
      .mockImplementationOnce(run).mockImplementationOnce(fail)
    await expect(synthesize('slow touches. '.repeat(31), 'max')).rejects.toThrow('No samples')
    expect(session.run).toHaveBeenCalledTimes(4)
    expect(phrases).toHaveLength(2)
    expect(session.run.mock.calls[1][0].input_ids.data).toEqual(session.run.mock.calls[2][0].input_ids.data)
  })

  it('does not retry if disposed during generation', async () => {
    const { synthesize, session, dispose } = await setup()
    session.run.mockImplementationOnce(async () => {
      await dispose()
      throw new Error('Stopped')
    })
    await expect(synthesize('Go!', 'max')).rejects.toThrow('Stopped')
    expect(session.run).toHaveBeenCalledOnce()
  })

  it('releases tensor memory on failure, refuses persistent silence and stops accepting work after disposal', async () => {
    const { synthesize, tensors, session, dispose } = await setup()
    session.run.mockImplementation(async ({ input_ids }) => ({
      waveform: { data: new Float32Array(1000), dispose: vi.fn() },
      durations: { data: new BigInt64Array(input_ids.data.length).fill(1n), dispose: vi.fn() }
    }))
    await expect(synthesize('walk', 'max')).rejects.toThrow('Invalid voice samples')
    expect(session.run).toHaveBeenCalledTimes(2)
    for (const tensor of tensors) expect(tensor.dispose).toHaveBeenCalledOnce()
    await dispose()
    await dispose()
    expect(session.release).toHaveBeenCalledOnce()
    await expect(synthesize('walk', 'max')).rejects.toThrow('Voice unavailable')
  })
})
