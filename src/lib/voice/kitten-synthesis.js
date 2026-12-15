import vocab from './kitten-vocab.json'

const RATE = 24000
const STYLE_WIDTH = 256
const STYLE_ROWS = 510
// The model permits up to 510 tokens. Shorter runs bound working memory, and
// prevent the voice from racing through the end of a long explanation.
const CHUNK_LIMIT = 176
const END_TOKEN = 10
const beats = ['Three.', 'Two.', 'One.', 'Go!']
const PAUSE = 2400

// eSpeak provides IPA, while Kitten's English training alphabet uses single
// tokens for diphthongs and affricates. Preserve the r in "thirty" and use
// the same vowel as "for" in "four", "fourteen" and "forty".
function englishPhones(ipa) {
  // In a drill, “alternate feet” uses the verb, with a final “-nate”.
  return ipa.replace(/ɔːltˈɜːnət/g, 'ˈɔːltɚnˌeɪt')
    .replace(/tʃ/g, 'ʧ').replace(/dʒ/g, 'ʤ')
    .replace(/aɪ/g, 'I').replace(/oʊ/g, 'O').replace(/aʊ/g, 'W').replace(/eɪ/g, 'A').replace(/ɔɪ/g, 'Y')
    .replace(/ɜː(?!ɹ)/g, 'ɜɹ').replace(/ɚɹ?/g, 'əɹ').replace(/ɐ/g, 'ə').replace(/ᵻ/g, 'ɪ')
    .replace(/[ː\u0329\u030d]/g, '').replace(/oɹ/g, 'ɔɹ').replace(/\s+/g, ' ').trim()
}

async function sentences(text, phonemize) {
  if (typeof text !== 'string' || text.length > 512) throw new Error('Invalid coach cue')
  const normalized = text.replace(/[’‘]/g, "'").replace(/&/g, ' and ')
    .replace(/(\d)\s*[x×]\s*(?=\d)/gi, '$1 by ').replace(/(\d)\s*v\s*(?=\d)/gi, '$1 versus ')
    .replace(/(\d)\s*[-–]\s*(?=\d)/g, '$1 to ').replace(/(\d)\.(?=\d)/g, '$1 point ')
    .replace(/\brep(s?)\b/gi, 'repetition$1')
    .replace(/[—–-]/g, ' ').replace(/[()]/g, ',').replace(/\s+/g, ' ').trim()
  if (!/[a-z0-9]/i.test(normalized) || /[^a-z0-9 ',.!?;:]/i.test(normalized)) throw new Error('Invalid English coach cue')
  // The phonemizer discards punctuation. Reattach it to the correct clause
  // so short instructions, questions, foot changes and targets stay distinct.
  const parts = normalized.split(/([,.!?;:]+)/)
  const clauses = []
  for (let i = 0; i < parts.length; i += 2) {
    const words = parts[i].trim()
    if (!words) continue
    const phones = englishPhones((await phonemize(words, 'en-us')).join(' '))
    if (!phones || [...phones].some(c => !Object.hasOwn(vocab, c))) throw new Error('Unsupported coach pronunciation')
    clauses.push(phones + (parts[i + 1]?.[0] || '.'))
  }
  return clauses
}

// Pack complete clauses first. Only split an oversized clause at a word
// boundary. Never truncate an instruction to fit a style vector.
function chunks(clauses) {
  const result = []
  let current = ''
  for (const clause of clauses) {
    const pieces = clause.length <= CHUNK_LIMIT ? [clause] : clause.split(' ')
    for (const piece of pieces) {
      if (piece.length > CHUNK_LIMIT) throw new Error('Coach word too long')
      if (current && current.length + piece.length + 1 > CHUNK_LIMIT) {
        result.push(current)
        current = ''
      }
      current += (current ? ' ' : '') + piece
    }
  }
  if (current) result.push(current)
  if (!result.length || result.length > 6) throw new Error('Unsupported coach cue length')
  return result
}

// Generate the count-in as one phrase to preserve its cadence. Use the
// model's frame durations to locate punctuation, then cut at the quietest
// 20 ms within 125 ms of each boundary. Each word plays on its own beat.
function countIn(raw, phones, frames, perFrame) {
  const words = []
  let start = 0
  let elapsed = 0
  for (let i = 0; i < phones.length; i++) {
    const center = elapsed * perFrame
    elapsed += frames[i] // first token is the start marker
    if (phones[i] !== ' ') continue
    let cut = center
    let lowest = Infinity
    for (let t = Math.max(start + 240, center - 3000); t < Math.min(raw.length - 240, center + 3000); t += 120) {
      let power = 0
      for (let j = t - 240; j < t + 240; j++) power += raw[j] * raw[j]
      if (power < lowest) {
        lowest = power
        cut = t
      }
    }
    words.push(trim(raw.subarray(start, cut), true))
    start = cut
  }
  words.push(trim(raw.subarray(start), true))
  return words
}

function trim(raw, beat = false) {
  let start = 0
  let end = raw.length
  while (start < end && Math.abs(raw[start]) < 0.005) start++
  while (end > start && Math.abs(raw[end - 1]) < 0.005) end--
  if (end <= start) throw new Error('Invalid voice samples')
  // Avoid clipping quiet initial consonants. The first sound of Go must be
  // close to the audio node's start, which also starts the practice clock.
  const pcm = raw.slice(Math.max(0, start - (beat ? 360 : 1200)), Math.min(raw.length, end + (beat ? 840 : 1680)))
  if (beat && pcm.length > RATE * 0.9) throw new Error('Countdown cue exceeded one beat')
  const fade = Math.min(120, Math.floor(pcm.length / 8))
  for (let i = 0; i < fade; i++) {
    pcm[i] *= i / fade
    pcm[pcm.length - 1 - i] *= i / fade
  }
  return pcm
}

export async function createKittenSynth({ ort, phonemize, model, voices }) {
  const session = await ort.InferenceSession.create(model, { executionProviders: ['wasm'] })
  let disposed = false
  const countIns = new Map()

  async function render(phones, style, beat = false) {
    const ids = [0, ...Array.from(phones, c => vocab[c]), END_TOKEN, 0]
    const offset = (ids.length - 1) * STYLE_WIDTH
    const inputs = {}
    let output
    try {
      inputs.input_ids = new ort.Tensor('int64', BigInt64Array.from(ids, BigInt), [1, ids.length])
      inputs.style = new ort.Tensor('float32', style.subarray(offset, offset + STYLE_WIDTH), [1, STYLE_WIDTH])
      inputs.speed = new ort.Tensor('float32', Float32Array.of(beat ? 1 : 1.02), [1])
      output = await session.run(inputs)
      const raw = output.waveform.data
      const frames = Array.from(output.durations.data, Number)
      if (!raw.length || raw.length > RATE * 30 || !raw.every(Number.isFinite) || frames.length !== ids.length)
        throw new Error('Invalid voice output')
      // The final token is padding. Leave one frame beyond speech.
      const perFrame = Math.round(raw.length / Math.max(1, frames.reduce((sum, n) => sum + n, 0)))
      const pcm = raw.subarray(0, raw.length - Math.max(0, frames.at(-1) - 1) * perFrame)
      return beat ? countIn(pcm, phones, frames, perFrame) : trim(pcm)
    } finally {
      for (const tensor of [...Object.values(inputs), ...Object.values(output || {})]) tensor.dispose()
    }
  }

  async function synthesize(text, voiceName) {
    if (disposed) throw new Error('Voice unavailable')
    const style = Object.hasOwn(voices, voiceName) && voices[voiceName]
    if (!(style instanceof Float32Array) || style.length !== STYLE_WIDTH * STYLE_ROWS)
      throw new Error('Missing coach voice')
    // A model run can fail or return unusable samples even after setup.
    // Retry just that part once per cue, within the same worker deadline.
    // Validation happens outside this retry and nothing has been played yet.
    let retried = false
    async function renderPart(phones, beat = false) {
      try {
        return await render(phones, style, beat)
      } catch (error) {
        if (retried || disposed) throw error
        retried = true
        return render(phones, style, beat)
      }
    }
    const beat = beats.indexOf(text)
    if (beat !== -1) {
      if (!countIns.has(voiceName)) {
        // Kitten's English phone tokens for "Three. Two. One. Go!". The
        // two lighter voices need a longer pause between "Two" and "One".
        const phones = voiceName === 'max' ? 'θɹˈi. tˈu. wˈʌn. ɡˈO!' : 'θɹˈi. tˈu... wˈʌn. ɡˈO!'
        const words = await renderPart(phones, true)
        if (disposed) throw new Error('Voice unavailable')
        countIns.set(voiceName, words)
      }
      // The parent worker transfers the buffer and detaches its original.
      return { samples: countIns.get(voiceName)[beat].slice(), sampleRate: RATE }
    }
    const pieces = chunks(await sentences(text, phonemize))
    const audio = []
    let length = 0
    for (const part of pieces) {
      if (disposed) throw new Error('Voice unavailable')
      const samples = await renderPart(part)
      if (disposed) throw new Error('Voice unavailable')
      if (audio.length) length += PAUSE
      length += samples.length
      if (length > RATE * 60) throw new Error('Voice cue too long')
      audio.push(samples)
    }
    if (audio.length === 1) return { samples: audio[0], sampleRate: RATE }
    const samples = new Float32Array(length)
    let offset = 0
    for (const part of audio) {
      samples.set(part, offset)
      offset += part.length + PAUSE
    }
    return { samples, sampleRate: RATE }
  }

  function dispose() {
    if (disposed) return
    disposed = true
    countIns.clear()
    return session.release()
  }
  return { synthesize, dispose }
}
