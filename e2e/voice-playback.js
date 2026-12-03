// Observe the actual PCM that the browser sends to Web Audio. Playback still
// uses the original start method, worker, local voice model and audio graph.
export async function observePlayback(page) {
  await page.addInitScript(() => {
    window.fieldVoiceBuffers = []
    const start = AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start = function (...args) {
      const pcm = this.buffer?.getChannelData(0)
      if (pcm && this.buffer.duration > 0.1) {
        let energy = 0
        for (const sample of pcm) energy += sample * sample
        window.fieldVoiceBuffers.push({ duration: this.buffer.duration, rms: Math.sqrt(energy / pcm.length) })
      }
      return start.apply(this, args)
    }
  })
}
