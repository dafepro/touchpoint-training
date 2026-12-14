// The first page may precede service worker control. Safari also restricts cache
// access in dedicated workers. Keep the optional public model in the page cache.
const cacheName = 'touchpoint-field-voice-v1'
// SHA-256 of the pinned Flite/SLT build (see scripts/field-voice). Fetch checks
// the whole download before a captive portal or truncated pack can enter the cache.
export const voicePackIntegrity = 'sha256-Z64WkIqzsN034pdmQqSM2OGW3GnGtj2miBrwrB7u0Ng='

async function keepPack(cache, url, response) {
  await cache.put(url, response)
  // Keep the previous release for tabs still using the preceding app shell.
  for (const old of (await cache.keys()).slice(0, -2)) await cache.delete(old)
}

// Cache only the public phrase dictionary. The decoder is part of the offline
// shell, so even the very first visit can save the data before SW control.
export async function loadVoicePhrases(url, load) {
  let cache
  try {
    cache = await globalThis.caches?.open('touchpoint-coaching-phrases-v1')
    const saved = await cache?.match(url)
    if (saved) return await saved.json()
  } catch { /* A damaged cache entry can be replaced by the current release. */ }

  const phrases = await load()
  if (cache) {
    try {
      await keepPack(cache, url, Response.json(phrases))
    } catch { /* Storage is optional, including on a low-space phone. */ }
  }
  return phrases
}

export async function fetchVoicePack(url) {
  let cache
  try {
    cache = await globalThis.caches?.open(cacheName)
    const saved = await cache?.match(url)
    if (saved) return saved
  } catch { /* Storage may be unavailable in a private tab. */ }

  const response = await fetch(url, { credentials: 'omit', integrity: voicePackIntegrity })
  if (!response.ok || response.redirected) throw new Error('Voice download failed')
  if (cache) {
    try {
      await keepPack(cache, url, response.clone())
    } catch { /* The voice can still run for this session. */ }
  }
  return response
}
