import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { loadVoicePack } from './voice-pack-cache.js'

// Hash distinct stand-ins for public assets, keeping Web Crypto verification real.
async function asset(key, version = 1) {
  const url = '/assets/kitten-' + key + '-' + version + '.bin'
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(url))
  return { key, url, integrity: 'sha256-' + btoa(String.fromCharCode(...new Uint8Array(digest))) }
}
const model = await asset('english')
const voice = await asset('max')
const body = bytes => new TextDecoder().decode(bytes)
const path = request => typeof request === 'string' ? request : new URL(request.url).pathname
let cache, entries, download

beforeEach(() => {
  entries = new Map()
  cache = {
    match: vi.fn(url => entries.get(url)?.clone()),
    put: vi.fn((url, response) => entries.set(url, response)),
    keys: vi.fn(() => [...entries.keys()].map(url => new Request('https://train.test' + url))),
    delete: vi.fn(request => entries.delete(path(request)))
  }
  vi.stubGlobal('caches', { open: vi.fn(async () => cache) })
  download = vi.fn(async url => new Response(url))
  vi.stubGlobal('fetch', download)
})
afterEach(() => vi.unstubAllGlobals())

it('pins each public asset, then opens fresh buffers offline even after the originals were transferred', async () => {
  const { signal } = new AbortController()
  const pack = [model, voice]
  const original = await loadVoicePack(signal, pack)
  for (const { key, url, integrity } of pack) {
    expect(download).toHaveBeenCalledWith(url, { credentials: 'omit', redirect: 'error', integrity, signal })
    expect(body(original[key])).toBe(url)
  }
  structuredClone(original, { transfer: Object.values(original) })
  download.mockRejectedValue(new Error('offline'))
  const reopened = await loadVoicePack(signal, pack)
  expect(body(reopened.english)).toBe(model.url)
  expect(body(reopened.max)).toBe(voice.url)
  expect(download).toHaveBeenCalledTimes(2)
  expect(cache.put).toHaveBeenCalledTimes(2)
})

it('refreshes only a corrupted cached asset and verifies the replacement before reuse', async () => {
  entries.set(model.url, new Response(model.url))
  entries.set(voice.url, new Response('truncated'))
  const pack = await loadVoicePack(undefined, [model, voice])
  expect(body(pack.max)).toBe(voice.url)
  expect(cache.delete).toHaveBeenCalledExactlyOnceWith(voice.url)
  expect(download).toHaveBeenCalledExactlyOnceWith(voice.url, expect.any(Object))
  expect(await entries.get(voice.url).text()).toBe(voice.url)
})

it.each([
  ['mismatched digest', () => new Response('<html>sign in</html>'), 'Invalid voice file'],
  ['HTTP error', () => new Response(model.url, { status: 503 }), 'Voice file unavailable'],
  ['redirect', () => ({ ok: true, redirected: true }), 'Voice file unavailable']
])('rejects %s responses even when the browser skips integrity checks', async (_, response, reason) => {
  download.mockResolvedValueOnce(response())
  await expect(loadVoicePack(undefined, [model])).rejects.toThrow(reason)
  expect(cache.put).not.toHaveBeenCalled()
})

it('retains verified downloads after an interrupted setup and retries only the missing file', async () => {
  const controller = new AbortController()
  const waiting = Promise.withResolvers()
  download.mockImplementation(async (url, { signal }) => {
    if (url === model.url) return new Response(url)
    signal.addEventListener('abort', () => waiting.reject(signal.reason), { once: true })
    return waiting.promise
  })
  const saved = Promise.withResolvers()
  cache.put.mockImplementationOnce((url, response) => {
    entries.set(url, response)
    saved.resolve()
  })
  const pending = loadVoicePack(controller.signal, [model, voice])
  await saved.promise
  controller.abort()
  await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
  expect([...entries.keys()]).toEqual([model.url])
  download.mockClear().mockImplementation(async url => new Response(url))
  await loadVoicePack(undefined, [model, voice])
  expect(download).toHaveBeenCalledExactlyOnceWith(voice.url, expect.any(Object))
})

it.each(['unsupported', 'private mode', 'read failure', 'low space', 'cleanup failure'])(
  'can use verified assets for this session when storage fails (%s)', async reason => {
    const error = new Error(reason)
    if (reason === 'unsupported') vi.stubGlobal('caches', undefined)
    if (reason === 'private mode') caches.open.mockRejectedValue(error)
    if (reason === 'read failure') cache.match.mockRejectedValue(error)
    if (reason === 'low space') cache.put.mockRejectedValue(error)
    if (reason === 'cleanup failure') cache.keys.mockRejectedValue(error)
    const pack = await loadVoicePack(undefined, [model])
    expect(body(pack.english)).toBe(model.url)
    expect(download).toHaveBeenCalledOnce()
  }
)

it('retains the previous release per file without deleting unchanged or unrelated assets', async () => {
  entries.set('/assets/kitten-danny-1.bin', new Response('another voice'))
  const releases = [model, await asset('english', 2), await asset('english', 3)].map(file => [file, voice])
  for (const pack of releases) await loadVoicePack(undefined, pack)
  expect(download).toHaveBeenCalledTimes(4)
  expect(cache.delete).toHaveBeenCalledOnce()
  expect(path(cache.delete.mock.calls[0][0])).toBe(model.url)
  download.mockRejectedValue(new Error('offline'))
  for (const pack of releases.slice(1)) {
    const reopened = await loadVoicePack(undefined, pack)
    expect(body(reopened.english)).toBe(pack[0].url)
    expect(body(reopened.max)).toBe(voice.url)
  }
})
