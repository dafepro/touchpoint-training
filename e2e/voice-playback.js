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
  window.__silentMedia = element => volume.get.call(element) === 0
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
    const heard = []
    window.voiceClips = []
    const groups = new WeakMap()
    let pending, sync
    // One Android count-in contains four words. Count a word only once
    // the actual playing media clock crosses its sample offset.
    Object.defineProperty(window, 'fieldVoiceBuffers', { get() { sync?.(); return heard } })
    const copy = AudioBuffer.prototype.copyToChannel
    AudioBuffer.prototype.copyToChannel = function (samples, channel, offset = 0) {
      if (samples.coachPhrase) {
        if (!groups.has(this)) groups.set(this, { words: [], next: 0 })
        pending = groups.get(this)
        let energy = 0
        for (const sample of samples) energy += sample * sample
        pending.words.push({
          ...samples.coachPhrase, duration: samples.length / this.sampleRate, sampleRate: this.sampleRate,
          rms: Math.sqrt(energy / samples.length), offset: offset / this.sampleRate
        })
      }
      return copy.call(this, samples, channel, offset)
    }

    function observe(group, position, time, route) {
      sync = () => {
        while (group.next < group.words.length && position() >= group.words[group.next].offset) {
          const cue = group.words[group.next++]
          cue.route = route
          cue.sessionType = navigator.audioSession?.type
          cue.startedAt = time + cue.offset
          if (group.words.length > 1) cue.endedAt = cue.startedAt + cue.duration
          heard.push(cue)
        }
      }
      sync()
    }

    const played = new WeakMap()
    const start = AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start = function (...args) {
      if (!window.__silentOutput(this.context)) throw new Error('Refusing to play through an unmuted output')
      const group = groups.get(this.buffer)
      if (group) {
        const at = this.context.currentTime
        observe(group, () => this.context.currentTime - at, at, 'context')
        this.addEventListener('ended', () => {
          sync?.()
          if (!group.stopped) group.words.at(-1).endedAt = this.context.currentTime
        }, { once: true })
        played.set(this, group)
      }
      return start.apply(this, args)
    }
    const stop = AudioBufferSourceNode.prototype.stop
    AudioBufferSourceNode.prototype.stop = function (...args) {
      const group = played.get(this)
      if (group) {
        group.stopped = true
        group.words[Math.max(0, group.next - 1)].stopped = true
        sync = null
      }
      return stop.apply(this, args)
    }
    const play = HTMLAudioElement.prototype.play
    HTMLAudioElement.prototype.play = function (...args) {
      const group = pending
      if (group && this.src.startsWith('blob:')) {
        this.addEventListener('playing', () => {
          if (!window.__silentMedia(this)) throw new Error('Unmuted test media')
          window.lastCoachClip = this
          window.voiceClips.push({ duration: this.duration, type: group.words[0].text })
          if (group.next === 0)
            observe(group, () => this.currentTime, performance.now() / 1000, 'media')
        }, { once: true, capture: true })
        this.addEventListener('ended', () => {
          sync?.()
          group.words.at(-1).endedAt = performance.now() / 1000
        }, { once: true, capture: true })
        const pause = this.pause
        this.pause = function () {
          if (!this.ended && !this.paused && group.next) {
            group.words[group.next - 1].stopped = true
            sync = null
          }
          return pause.call(this)
        }
      }
      return play.apply(this, args)
    }
  })
}
