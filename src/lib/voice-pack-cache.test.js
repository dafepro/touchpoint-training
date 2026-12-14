import { afterEach, expect, it, vi } from 'vitest'
import { fetchVoicePack, loadVoicePhrases, voicePackIntegrity } from './voice-pack-cache.js'

const wasm = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0])
const url = 'https://train.test/assets/field-voice-Abc12345.wasm'
afterEach(() => vi.unstubAllGlobals())

it('keeps an optional public voice through an offline reload', async () => {
  const entries = new Map()
  const cache = { match: key => entries.get(key)?.clone(), put: (key, r) => entries.set(key, r), keys: () => [...entries.keys()] }
  vi.stubGlobal('caches', { open: async () => cache })
  const download = vi.fn(async () => new Response(wasm))
  vi.stubGlobal('fetch', download)
  await fetchVoicePack(url)
  download.mockRejectedValue(new Error('offline'))
  expect(new Uint8Array(await (await fetchVoicePack(url)).arrayBuffer())).toEqual(wasm)
  expect(download).toHaveBeenCalledExactlyOnceWith(url, { credentials: 'omit', integrity: voicePackIntegrity })
})

it('keeps a captive-portal response out of the voice cache', async () => {
  const cache = { match: vi.fn(), put: vi.fn() }
  vi.stubGlobal('caches', { open: async () => cache })
  vi.stubGlobal('fetch', async () => { throw new TypeError('Integrity verification failed') })
  await expect(fetchVoicePack(url)).rejects.toThrow('Integrity verification failed')
  expect(cache.put).not.toHaveBeenCalled()
})

it('still opens the voice when browser storage is unavailable', async () => {
  vi.stubGlobal('caches', { open: async () => { throw new Error('Storage unavailable') } })
  vi.stubGlobal('fetch', async () => new Response(wasm))
  expect(new Uint8Array(await (await fetchVoicePack(url)).arrayBuffer())).toEqual(wasm)
  expect(await loadVoicePhrases('a', async () => ({ 'Go!': 'encoded' }))).toEqual({ 'Go!': 'encoded' })
})

it('keeps the current and previous neural dictionary across reloads and replaces unreadable data', async () => {
  const entries = new Map()
  const cache = {
    match: key => entries.get(key)?.clone(),
    put: (key, response) => entries.set(key, response),
    keys: () => [...entries.keys()],
    delete: key => entries.delete(key)
  }
  vi.stubGlobal('caches', { open: async () => cache })
  const load = vi.fn(async () => ({ 'Go!': 'encoded' }))
  for (const key of ['old', 'previous', 'current']) await loadVoicePhrases(key, load)
  expect([...entries.keys()]).toEqual(['previous', 'current'])
  expect(await loadVoicePhrases('current', load)).toEqual({ 'Go!': 'encoded' })
  expect(load).toHaveBeenCalledTimes(3)
  entries.set('current', new Response('truncated'))
  await loadVoicePhrases('current', load)
  expect(load).toHaveBeenCalledTimes(4)
  expect(await entries.get('current').json()).toEqual({ 'Go!': 'encoded' })
})
