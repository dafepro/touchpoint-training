export const kittenParts = ['danny', 'english', 'max', 'runtime', 'serena']
export const kittenPart = path =>
  /^\/assets\/kitten-(english|runtime|max|danny|serena)-[a-f0-9]{16}\.(?:onnx|wasm|bin)$/.exec(path)?.[1]

// Install before navigation. Keep the real Web Audio clock and ended events,
// including for unlabelled tones, but silence the last hop to every speaker.
export function silenceAudio() {
  if (window.__silentOutput) return
  const sinks = new WeakMap()
  window.__silentOutput = context => sinks.get(context)?.gain.value === 0
  if (window.AudioNode) {
    const connect = AudioNode.prototype.connect
    AudioNode.prototype.connect = function (target, ...args) {
      if (target !== this.context.destination) return connect.call(this, target, ...args)
      let sink = sinks.get(this.context)
      if (!sink) {
        sink = this.context.createGain()
        sink.gain.value = 0
        connect.call(sink, target)
        sinks.set(this.context, sink)
      }
      connect.call(this, sink, ...args)
      return target
    }
  }
  // Video tests use native muted and the player reads volume to update its
  // mute icon. Preserve the requested level while silencing native playback.
  const media = HTMLMediaElement.prototype
  const volume = Object.getOwnPropertyDescriptor(media, 'volume')
  const muted = Object.getOwnPropertyDescriptor(media, 'muted')
  const levels = new WeakMap()
  function silence(element) {
    volume.set.call(element, 0)
    if (volume.get.call(element) !== 0) throw new Error('Could not silence browser media')
  }
  Object.defineProperty(media, 'volume', {
    ...volume,
    get() { return levels.get(this) ?? 1 },
    set(level) { silence(this); levels.set(this, Number(level)) }
  })
  Object.defineProperty(media, 'muted', {
    ...muted,
    set(value) { silence(this); muted.set.call(this, value) }
  })
  const play = media.play
  media.play = function (...args) {
    silence(this)
    return play.apply(this, args)
  }
}

// Inspect the PCM before the silent output. Priming a cue must never count
// as playing it. Always pair this observer with silenceAudio in the fixture.
export async function observePlayback(page) {
  await page.addInitScript(() => {
    window.fieldVoiceBuffers = []
    const phraseFor = new WeakMap()
    const copy = AudioBuffer.prototype.copyToChannel
    AudioBuffer.prototype.copyToChannel = function (samples, ...args) {
      if (samples.coachPhrase) phraseFor.set(this, samples.coachPhrase)
      return copy.call(this, samples, ...args)
    }
    const played = new WeakMap()
    const start = AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start = function (...args) {
      if (!window.__silentOutput(this.context)) throw new Error('Refusing to play through an unmuted output')
      const pcm = this.buffer?.getChannelData(0)
      if (pcm && phraseFor.has(this.buffer)) {
        let energy = 0
        for (const sample of pcm) energy += sample * sample
        const cue = {
          ...phraseFor.get(this.buffer), duration: this.buffer.duration, sampleRate: this.buffer.sampleRate,
          rms: Math.sqrt(energy / pcm.length), startedAt: this.context.currentTime
        }
        this.addEventListener('ended', () => { cue.endedAt = this.context.currentTime }, { once: true })
        played.set(this, cue)
        window.fieldVoiceBuffers.push(cue)
      }
      return start.apply(this, args)
    }
    const stop = AudioBufferSourceNode.prototype.stop
    AudioBufferSourceNode.prototype.stop = function (...args) {
      const cue = played.get(this)
      if (cue) cue.stopped = true
      return stop.apply(this, args)
    }
  })
}
