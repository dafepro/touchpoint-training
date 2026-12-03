import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { loadFlite } from '../../src/lib/voice/flite.js'

const moduleUrl = new URL('../../src/lib/voice/field-voice.wasm', import.meta.url)
const synthesize = await loadFlite(readFileSync(moduleUrl))

test('packaged field voice generates distinct audible PCM for custom coaching cues', () => {
  const left = synthesize('Left foot, thirty seconds.')
  const right = synthesize('Right foot, forty seconds.')
  assert.equal(left.sampleRate, 16000)
  assert.ok(left.samples.length > 16000)
  assert.ok(left.samples.some(sample => Math.abs(sample) > 0.1))
  assert.notDeepEqual(left.samples.slice(0, 8192), right.samples.slice(0, 8192))
})

test('each countdown begins promptly and finishes before the following tick', () => {
  for (const cue of ['Three', 'Two', 'One']) {
    const { samples, sampleRate } = synthesize(cue)
    assert.ok(samples.length / sampleRate > 0.15)
    assert.ok(samples.length / sampleRate < 0.9)
    assert.ok(samples.slice(0, sampleRate * 0.04).some(value => Math.abs(value) >= 80 / 32768))
  }
})

test('invalid or oversized cues do not prevent subsequent synthesis', () => {
  for (const text of ['', '⚽', 'x'.repeat(512), '3'.repeat(511), 'w '.repeat(100)]) assert.throws(() => synthesize(text))
  assert.ok(synthesize('Player’s left — three!').samples.length > 1000)
})
