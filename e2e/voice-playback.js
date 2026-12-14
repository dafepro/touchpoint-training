// Observe the actual PCM that the browser sends to Web Audio. Playback still
// uses the original decoders, start method and audio graph.
export async function observePlayback(page) {
  await page.addInitScript(() => {
    window.fieldVoiceBuffers = []
    // Both decoded neural samples and worker PCM carry their origin. Loading
    // voice files or priming a countdown must never count as hearing a cue.
    const phraseFor = new WeakMap()
    const copy = AudioBuffer.prototype.copyToChannel
    AudioBuffer.prototype.copyToChannel = function (samples, ...args) {
      if (samples.coachPhrase) phraseFor.set(this, samples.coachPhrase)
      return copy.call(this, samples, ...args)
    }
    const played = new WeakMap()
    const start = AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start = function (...args) {
      const pcm = this.buffer?.getChannelData(0)
      if (pcm && phraseFor.has(this.buffer)) {
        let energy = 0
        for (const sample of pcm) energy += sample * sample
        const cue = { ...phraseFor.get(this.buffer), duration: this.buffer.duration, rms: Math.sqrt(energy / pcm.length) }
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
