import { expect, it } from 'vitest'
import { shortAudioClips } from './short-audio.js'

const buffer = (samples, sampleRate = 24000) => ({ sampleRate, getChannelData: () => samples })

async function read(blob, rate) {
  expect(blob.type).toBe('audio/wav')
  const data = new DataView(await blob.arrayBuffer())
  const tag = offset => String.fromCharCode(...new Uint8Array(data.buffer, offset, 4))
  expect([tag(0), tag(8), tag(12), tag(36)]).toEqual(['RIFF', 'WAVE', 'fmt ', 'data'])
  expect(data.getUint32(4, true)).toBe(blob.size - 8)
  expect(data.getUint32(16, true)).toBe(16)
  expect(data.getUint16(20, true)).toBe(1)
  expect(data.getUint16(22, true)).toBe(1)
  expect(data.getUint32(24, true)).toBe(rate)
  expect(data.getUint32(28, true)).toBe(rate * 2)
  expect(data.getUint16(32, true)).toBe(2)
  expect(data.getUint16(34, true)).toBe(16)
  expect(data.getUint32(40, true)).toBe(blob.size - 44)
  return Int16Array.from({ length: (blob.size - 44) / 2 }, (_, i) => data.getInt16(44 + 2 * i, true))
}

it('writes one mono little-endian PCM clip with the original rate and saturates outliers', async () => {
  const samples = Float32Array.of(-2, -1, -0.5, 0, 0.25, 1, 2)
  const clips = shortAudioClips(buffer(samples, 16000))
  expect(clips).toHaveLength(1)
  expect([...await read(clips[0], 16000)]).toEqual([-32768, -32768, -16384, 0, 8192, 32767, 32767])
})

it('finds a pause away from the midpoint and retains the entire original sequence', async () => {
  const rate = 24000
  const samples = new Float32Array(rate * 7).fill(0.25)
  samples.fill(0, rate * 3, rate * 3.1)
  samples.fill(-0.5, rate * 3.1)
  const clips = shortAudioClips(buffer(samples))
  expect(clips).toHaveLength(2)
  const [a, b] = await Promise.all(clips.map(clip => read(clip, rate)))
  expect(a.length / rate).toBeGreaterThan(3)
  expect(a.length / rate).toBeLessThan(3.1)
  expect(a.length + b.length).toBe(samples.length)
  expect(a.every((v, i) => v === samples[i] * 32768)).toBe(true)
  expect(b.every((v, i) => v === samples[i + a.length] * 32768)).toBe(true)
})

it.each([4.75, 4.751, 9.501, 59.8])('bounds every part of %s seconds and softens only internal joins', async seconds => {
  const rate = 24000
  const samples = new Float32Array(Math.round(seconds * rate)).fill(0.5)
  const clips = shortAudioClips(buffer(samples))
  const parts = await Promise.all(clips.map(clip => read(clip, rate)))
  expect(parts.reduce((total, part) => total + part.length, 0)).toBe(samples.length)
  expect(parts.length === 1).toBe(seconds === 4.75)
  for (const [i, part] of parts.entries()) {
    expect(part.length / rate).toBeLessThan(4.8)
    expect(part.length / rate).toBeGreaterThanOrEqual(1.5)
    expect(part[0]).toBe(i ? 0 : 16384)
    expect(part.at(-1)).toBe(i === parts.length - 1 ? 16384 : 0)
    expect(part[48]).toBe(16384)
    expect(part.at(-49)).toBe(16384)
  }
  expect(samples.every(v => v === 0.5)).toBe(true)
})
