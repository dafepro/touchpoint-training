// The first page may precede service worker control. Safari also restricts cache
// access in dedicated workers. Keep the optional public model in the page cache.
const cacheName = 'touchpoint-field-voice-v1'
// SHA-256 of the pinned Flite/SLT build (see scripts/field-voice). Fetch checks
// the whole download before a captive portal or truncated pack can enter the cache.
export const voicePackIntegrity = 'sha256-Z64WkIqzsN034pdmQqSM2OGW3GnGtj2miBrwrB7u0Ng='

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
      await cache.put(url, response.clone())
      // Keep the previous pack for tabs still using the preceding app release.
      for (const old of (await cache.keys()).slice(0, -2)) await cache.delete(old)
    } catch { /* The voice can still run for this session. */ }
  }
  return response
}
