// Keep a margin below Chromium's five-second threshold for transient media.
// Look for 40 ms of quiet near a balanced split. Leave at least 1.5 seconds
// for the next clip so a final syllable never needs its own player.
function boundary(samples, rate, start, limit) {
  const remaining = samples.length - start
  if (remaining <= limit) return samples.length
  const target = start + remaining / Math.ceil(remaining / limit)
  const margin = Math.ceil(rate * 1.5)
  const last = Math.min(start + limit, samples.length - margin)
  const step = Math.max(1, Math.round(rate / 100))
  let best = Math.round(target), lowest = Infinity
  for (let i = start + margin; i <= last; i += step) {
    let energy = 0
    for (let j = i - 2 * step; j < i + 2 * step; j++) energy += samples[j] * samples[j]
    const score = energy / (4 * step) + 0.00001 * ((i - target) / rate) ** 2
    if (score < lowest) {
      best = i
      lowest = score
    }
  }
  return best
}

function wav(samples, rate, start, end) {
  const size = 2 * (end - start)
  const data = new DataView(new ArrayBuffer(44 + size))
  function tag(offset, text) {
    for (let i = 0; i < text.length; i++) data.setUint8(offset + i, text.charCodeAt(i))
  }
  tag(0, 'RIFF')
  data.setUint32(4, size + 36, true)
  tag(8, 'WAVEfmt ')
  data.setUint32(16, 16, true)
  data.setUint16(20, 1, true) // PCM
  data.setUint16(22, 1, true) // mono
  data.setUint32(24, rate, true)
  data.setUint32(28, rate * 2, true)
  data.setUint16(32, 2, true)
  data.setUint16(34, 16, true)
  tag(36, 'data')
  data.setUint32(40, size, true)

  // If speech has no real pause, soften the join without removing any time.
  const ramp = Math.max(1, Math.round(rate * 0.002))
  for (let i = start; i < end; i++) {
    let value = samples[i]
    if (start && i - start < ramp) value *= (i - start) / ramp
    if (end < samples.length && end - i <= ramp) value *= (end - 1 - i) / ramp
    const pcm = Math.round(Math.max(-32768, Math.min(32767, value * 32768)))
    data.setInt16(44 + (i - start) * 2, pcm, true)
  }
  return new Blob([data.buffer], { type: 'audio/wav' })
}

export function shortAudioClips(buffer) {
  const samples = buffer.getChannelData(0)
  const rate = buffer.sampleRate
  if (!Number.isInteger(rate) || rate <= 0 || !samples.length) throw new Error('Invalid coach audio')
  const limit = Math.floor(rate * 4.75)
  const clips = []
  for (let start = 0; start < samples.length;) {
    const end = boundary(samples, rate, start, limit)
    clips.push(wav(samples, rate, start, end))
    start = end
  }
  return clips
}
