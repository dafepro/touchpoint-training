// Observe the actual PCM that the browser sends to Web Audio. Playback still
// uses the original start method, worker, local voice model and audio graph.
export async function observePlayback(page) {
  await page.addInitScript(() => {
    window.fieldVoiceBuffers = []
    // Link the worker's words to the actual buffer. Merely downloading the
    // model or preloading a countdown must never count as hearing a cue.
    const textFor = new WeakMap()
    window.Worker = class extends Worker {
      constructor(...args) {
        super(...args)
        this.pending = new Map()
        this.addEventListener('message', ({ data }) => {
          if (data.samples) textFor.set(data.samples, this.pending.get(data.id))
          this.pending.delete(data.id)
        })
      }
      postMessage(data, ...args) {
        if (data?.text && data.id != null) this.pending.set(data.id, data.text)
        return super.postMessage(data, ...args)
      }
    }
    const copy = AudioBuffer.prototype.copyToChannel
    AudioBuffer.prototype.copyToChannel = function (samples, ...args) {
      if (textFor.has(samples)) textFor.set(this, textFor.get(samples))
      return copy.call(this, samples, ...args)
    }
    const played = new WeakMap()
    const start = AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start = function (...args) {
      const pcm = this.buffer?.getChannelData(0)
      if (pcm && textFor.has(this.buffer)) {
        let energy = 0
        for (const sample of pcm) energy += sample * sample
        const cue = { text: textFor.get(this.buffer), duration: this.buffer.duration, rms: Math.sqrt(energy / pcm.length) }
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
