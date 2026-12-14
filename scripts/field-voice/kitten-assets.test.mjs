import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { assets, kittenAssets } from './kitten-assets.mjs'
import { COACH_VOICES } from '../../src/lib/coach-voices.js'

test('a single model serves every selectable voice and each download is pinned', () => {
  const manifest = kittenAssets().config().define.__KITTEN_ASSETS__
  const expected = ['runtime', 'english', ...COACH_VOICES.map(voice => voice.id)]
  assert.deepEqual(assets.map(asset => asset.key).sort(), expected.sort())
  for (const { key, url, sha256, path } of assets) {
    const bytes = readFileSync(path)
    const hash = createHash('sha256').update(bytes).digest()
    assert.equal(hash.toString('hex'), sha256)
    assert.ok(url.startsWith('/assets/kitten-' + key + '-' + sha256.slice(0, 16)))
    assert.deepEqual(JSON.parse(manifest).find(file => file.key === key),
      { key, url, integrity: 'sha256-' + hash.toString('base64') })
    if (url.endsWith('.bin')) assert.equal(bytes.length, 510 * 256 * 4)
  }
})
