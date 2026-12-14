// Only public, pinned model bytes belong in Cache Storage. Workout text and
// synthesized audio never leave the tab. Reuse individual files across releases.
const cacheName = 'touchpoint-kitten-v1'

async function matches(bytes, integrity) {
  const hash = await globalThis.crypto.subtle.digest('SHA-256', bytes)
  return 'sha256-' + btoa(String.fromCharCode(...new Uint8Array(hash))) === integrity
}

async function loadFile(cache, { key, url, integrity }, signal) {
  if (cache) {
    try {
      const cached = await cache.match(url)
      if (cached) {
        const bytes = await cached.arrayBuffer()
        if (await matches(bytes, integrity)) return [key, bytes]
        await cache.delete(url)
      }
    } catch { /* Fall through to a fresh, verified copy. */ }
  }
  const response = await fetch(url, { credentials: 'omit', redirect: 'error', signal, integrity })
  if (!response.ok || response.redirected) throw new Error('Voice file unavailable')
  const bytes = await response.arrayBuffer()
  if (!(await matches(bytes, integrity))) throw new Error('Invalid voice file')
  try {
    await cache?.put(url, new Response(bytes))
  } catch { /* Low-space and private tabs can still coach this workout. */ }
  return [key, bytes]
}

export async function loadVoicePack(signal, assets = __KITTEN_ASSETS__) {
  let cache
  try { cache = await globalThis.caches?.open(cacheName) } catch { /* Persistence is optional. */ }
  const files = await Promise.all(assets.map(asset => loadFile(cache, asset, signal)))
  // Retain the last version of each file for any older, still-open app shell.
  if (cache) {
    try {
      const requests = await cache.keys()
      for (const { key } of assets) {
        const versions = requests.filter(req => new URL(req.url).pathname.startsWith('/assets/kitten-' + key + '-'))
        for (const old of versions.slice(0, -2)) await cache.delete(old)
      }
    } catch { /* Cache cleanup must never block a practice. */ }
  }
  return Object.fromEntries(files)
}
