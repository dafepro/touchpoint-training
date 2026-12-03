// Returns WASI's EBADF for file descriptors. The synthesizer only reads its
// compiled-in voice and writes PCM to WASM memory. No host filesystem exists.
const badFileDescriptor = () => 8
const imports = {
  wasi_snapshot_preview1: {
    fd_close: badFileDescriptor,
    fd_fdstat_get: badFileDescriptor,
    fd_prestat_get: badFileDescriptor,
    fd_prestat_dir_name: badFileDescriptor,
    fd_read: badFileDescriptor,
    fd_seek: badFileDescriptor,
    fd_write: badFileDescriptor,
    proc_exit() { throw new Error('Voice stopped') }
  }
}

const encoder = new TextEncoder()

export async function loadFlite(binary) {
  const { instance } = await WebAssembly.instantiate(binary, imports)
  const voice = instance.exports
  voice._initialize()
  if (!voice.cue_init()) throw new Error('Voice initialization failed')

  return function synthesize(text) {
    // The US-English lexicon expects plain text. Normalize typographic marks
    // before passing a bounded, NUL-terminated cue to the native bridge.
    const cue = text.normalize('NFKD').replace(/\p{Mark}/gu, '')
      .replace(/[‘’]/g, "'").replace(/[‐-―]/g, ' ')
      .replace(/[^\x20-\x7e]/g, ' ').trim()
    const bytes = encoder.encode(cue)
    // Spelling out long identifiers can expand a few hundred bytes into minutes
    // of audio. Reject them before entering the bounded native allocator.
    if (!/[a-z0-9]/i.test(cue) || bytes.length >= 512 || /[a-z0-9]{48}|\d{11}/i.test(cue) ||
        cue.split(/\s+/).length > 60) throw new Error('Invalid spoken cue')
    const input = new Uint8Array(voice.memory.buffer, voice.cue_input(), bytes.length + 1)
    input.set(bytes)
    input[bytes.length] = 0

    try {
      const length = voice.cue_synthesize()
      if (!length) throw new Error('Empty spoken cue')
      const rate = voice.cue_rate()
      const pcm = new Int16Array(voice.memory.buffer, voice.cue_samples(), length)
      // Flite pads short words with around 200 ms of leading silence. Trim to
      // a 25 ms margin so a spoken countdown lands on its visible tick.
      let first = 0, last = length - 1
      while (first <= last && Math.abs(pcm[first]) < 80) first++
      if (first > last) throw new Error('Silent spoken cue')
      while (Math.abs(pcm[last]) < 80) last--
      const margin = Math.round(rate * 0.025)
      const voiced = pcm.subarray(Math.max(0, first - margin), Math.min(length, last + margin + 1))
      return { samples: Float32Array.from(voiced, sample => sample / 32768), sampleRate: rate }
    } finally {
      voice.cue_release()
    }
  }
}
