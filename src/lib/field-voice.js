import { createVoiceEngine } from './field-voice-engine.js'
import { cueBuffer, cueDuration, levelVoice } from './voice/cue-sound.js'
import { audioMode, createCueFocus } from './voice/audio-focus.js'
import { playAndroidSpeech } from './voice/android-speech.js'

const maxClips = 24

export function createFieldVoice({ onInterrupted } = {}) {
  let context, engine, stop, beatTimer
  let mode = audioMode()
  const focus = createCueFocus()
  let disposed = false
  let ready = false
  let generation = 0
  const clips = new Map()
  const controller = new AbortController()
  let voice = 'max'

  function stopOutput() {
    clearTimeout(beatTimer)
    stop?.()
    stop = null
  }

  function cancel() {
    generation++
    stopOutput()
    focus.release()
  }

  function dispose() {
    if (disposed) return
    disposed = true
    controller.abort()
    ready = false
    cancel()
    clips.clear()
    engine?.dispose()
    engine = null
    if (context) {
      context.onstatechange = null
      context.close().catch(() => {})
      context = null
    }
  }

  async function enable() {
    const Audio = window.AudioContext || window.webkitAudioContext
    if (!Audio || disposed || context) throw new Error('Voice unavailable')
    context = new Audio()
    // Unlock Web Audio in the tap handler, before loading the optional voice.
    let timeout
    try {
      const unlock = context.resume()
      const loaded = createVoiceEngine(controller.signal).then((result) => {
        if (disposed) result.dispose()
        else engine = result
      })
      await Promise.race([
        Promise.all([unlock, loaded]),
        new Promise((_, reject) => {
          timeout = setTimeout(() => reject(new Error('Voice setup timed out')), 120000)
        })
      ])
      if (disposed || context?.state !== 'running') throw new Error('Voice interrupted')
      ready = true
      context.onstatechange = () => {
        if (ready && context.state !== 'running') {
          ready = false
          cancel()
          onInterrupted?.()
        }
      }
    } catch (error) {
      dispose()
      throw error
    } finally {
      clearTimeout(timeout)
    }
  }

  function setVoice(next) {
    if (next === voice) return
    cancel()
    engine?.clearQueue()
    clips.clear()
    voice = next
  }

  function clip(text, upcoming = false) {
    if (!ready) return Promise.reject(new Error('Voice unavailable'))
    const cached = clips.get(text)
    if (cached) {
      if (!upcoming) engine.prioritize?.(text, voice)
      clips.delete(text)
      clips.set(text, cached)
      return cached
    }
    const pending = engine.synthesize(text, voice, upcoming).then(levelVoice)
    clips.set(text, pending)
    if (clips.size > maxClips) clips.delete(clips.keys().next().value)
    pending.catch(() => {
      if (clips.get(text) === pending) clips.delete(text)
    })
    return pending
  }

  async function speak(text, onEnded, {
    sound, maxSeconds = Infinity, shortText, solo = true, onPlay, continuing = false, beats, onModeChange
  } = {}) {
    // Keep one session across an already-started briefing and its beats.
    // An explicit cancellation always releases it immediately.
    if (stop) focus.release()
    stopOutput()
    const requested = ++generation
    const current = () => requested === generation && !disposed
    const deadline = performance.now() + maxSeconds * 1000
    const fits = speech => cueDuration(speech, sound) * 1000 <= deadline - performance.now()
    let speech, buffer
    try {
      if (beats) {
        // One short media clip avoids raising the podcast volume between counts.
        const words = await Promise.all(beats.map(word => clip(word)))
        if (!current()) return
        const rate = words[0].sampleRate
        buffer = context.createBuffer(1, rate * (words.length - 1) + words.at(-1).samples.length, rate)
        words.forEach((word, index) => buffer.copyToChannel(word.samples, 0, index * rate))
      } else {
        for (const line of [text, shortText]) {
          if (!line || !fits(null)) continue
          speech = await clip(line)
          if (!current()) return
          if (fits(speech)) break
          speech = null
        }
      }
    } catch (error) {
      if (!current()) return
      focus.release()
      throw error
    }
    if (!ready || context.state !== 'running') throw new Error('Voice interrupted')
    if (!buffer && !speech && (!sound || !fits(null))) {
      focus.release()
      onEnded?.()
      return
    }
    buffer ??= cueBuffer(context, speech, sound)
    let beat = 0
    const interrupted = () => {
      if (!current()) return
      cancel()
      onInterrupted?.()
    }
    const started = elapsed => {
      if (!current()) return
      onPlay?.(beat)
      if (!beats || !current()) return
      // Announce each digit and authorize Go against actual media position.
      // A blocked, paused or stalled element cannot start the clock.
      function next() {
        if (!current()) return
        const remaining = (beat + 1 - elapsed()) * 1000
        if (remaining < -500) return interrupted()
        if (remaining <= 0) onPlay?.(++beat)
        if (current() && beat < beats.length - 1)
          beatTimer = setTimeout(next, Math.max(8, (beat + 1 - elapsed()) * 1000))
      }
      beatTimer = setTimeout(next, 1000)
    }
    const ended = () => {
      if (!current()) return
      if (beats && beat < beats.length - 1) return interrupted()
      stop = null
      focus.end(continuing)
      onEnded?.()
    }
    const canStart = () => current() && ready && context.state === 'running' &&
      (!Number.isFinite(deadline) || performance.now() + buffer.duration * 1000 <= deadline)
    const playBuffer = () => {
      if (!current()) return
      if (!canStart()) return ended()
      const node = context.createBufferSource()
      node.buffer = buffer
      node.connect(context.destination)
      node.onended = () => { node.disconnect(); ended() }
      stop = () => {
        node.onended = null
        node.stop()
        node.disconnect()
      }
      if (mode === 'session' && !focus.begin(solo)) {
        mode = 'system'
        onModeChange?.(mode)
      }
      try {
        const t = context.currentTime
        node.start()
        started(() => context.currentTime - t)
      } catch (error) {
        node.onended = null
        node.disconnect()
        stop = null
        focus.release()
        throw error
      }
    }
    if (mode !== 'android') return playBuffer()
    stop = playAndroidSpeech(buffer, {
      started, ended, interrupted, canStart,
      unavailable() {
        if (!current()) return
        // Only retry through the gesture-unlocked output before the first
        // word. Keep the rest of this practice on that same working output.
        mode = 'system'
        onModeChange?.(mode)
        try { playBuffer() } catch { interrupted() }
      }
    })
  }

  function prime(texts) {
    // Background hints are opportunistic. Required count-in beats are
    // awaited by the briefing before its first tick can play.
    return Promise.all(texts.map(text => clip(text, true))).then(() => true, () => false)
  }

  function playbackMs() {
    return context.currentTime * 1000
  }

  return { enable, setVoice, speak, prime, cancel, dispose, playbackMs }
}

// Start the audio context inside the original Start with audio gesture, before
// the asynchronous session write and route change. Exactly one runner may
// claim it. A navigation failure must neither start work nor leave audio open.
export function launchCoach(onSettled) {
  const launch = {}
  const player = createFieldVoice({ onInterrupted: () => launch.interrupt?.() })
  const ready = player.enable().then(() => true, () => false)
  let pending = true
  const expire = () => {
    if (pending) player.dispose()
    pending = false
    clearTimeout(timeout)
    document.removeEventListener('visibilitychange', expire)
    onSettled?.()
  }
  const timeout = setTimeout(expire, 30000)
  document.addEventListener('visibilitychange', expire)
  launch.dispose = expire
  launch.take = onInterrupted => {
    if (!pending) return null
    pending = false
    expire()
    launch.interrupt = onInterrupted
    return { player, ready }
  }
  return launch
}
