// A rising fifth for work, the same two notes descending for rest, then
// the whole G major arpeggio at the finish. All three fit in half a second.
const signals = {
  start: { notes: [392, 587], beat: 0.085, lead: 0.12 },
  rest: { notes: [587, 392], beat: 0.12, lead: 0.15 },
  finish: { notes: [392, 494, 587, 784], beat: 0.1, lead: 0.27 }
}
const release = 0.18

export function cueDuration(speech, sound) {
  const signal = signals[sound]
  const words = speech ? speech.samples.length / speech.sampleRate : 0
  if (!signal) return words
  return Math.max(signal.beat * (signal.notes.length - 1) + release, signal.lead + words)
}

// Balance the one-word countdown with quieter instructions, keeping peak
// headroom for the tail of the signal under the first word.
export function levelVoice(speech) {
  const { samples } = speech
  let energy = 0, peak = 0
  for (const sample of samples) {
    energy += sample * sample
    peak = Math.max(peak, Math.abs(sample))
  }
  const rms = Math.sqrt(energy / samples.length)
  const gain = Math.min(1.5, 0.14 / rms, 0.8 / peak)
  for (let i = 0; i < samples.length; i++) samples[i] *= gain
  return speech
}

// Render the short mallet tones and voice into the same buffer. Stopping
// or replacing a prompt then also stops any remaining notes.
export function cueBuffer(context, speech, sound) {
  const rate = speech?.sampleRate ?? 16000
  const signal = signals[sound]
  const length = Math.ceil(rate * cueDuration(speech, sound))
  const buffer = context.createBuffer(1, length, rate)
  if (speech) buffer.copyToChannel(speech.samples, 0, Math.round(rate * (signal?.lead ?? 0)))
  if (signal) {
    const output = buffer.getChannelData(0)
    signal.notes.forEach((frequency, index) => {
      const offset = Math.round(rate * index * signal.beat)
      for (let i = 0; i < release * rate; i++) {
        const t = i / rate
        const angle = 2 * Math.PI * frequency * t
        const envelope = Math.min(1, t / 0.004) * Math.exp(-22 * t) * (1 - t / release)
        output[offset + i] += 0.15 * envelope * (Math.sin(angle) + 0.22 * Math.sin(2 * angle))
      }
    })
  }
  return buffer
}
