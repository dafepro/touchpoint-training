import { useEffect, useRef, useState } from 'react'
import { createFieldVoice } from '../lib/field-voice.js'
import { audioMode, pauseDuringSpeech, saveMusicPreference } from '../lib/voice/audio-focus.js'
import { COACH_VOICES, getCoachVoice, saveCoachVoice } from '../lib/coach-voices.js'
import { coachCue, coachIntro, countIn, startCues, upcomingCoachLines } from '../domain/coach-script.js'
import { COACH_ROUND_SECONDS } from '../domain/session.js'

const visible = () => document.visibilityState === 'visible' && !document.querySelector('dialog[open]')
const canPlay = state => state.available && !state.blocked && !state.finishing && visible()
const identity = state => [state.sessionId, state.phase, state.row?.id, state.drill?.id].join(':')
const interval = state => state.warmup || state.cooldown
const openRound = state => interval(state) ? interval(state).durationSec == null : state.row?.mode === 'practice'
const elapsed = state => interval(state)?.elapsedSec ??
  (state.row?.mode === 'time' ? state.row.actual : state.practiceSeconds) ?? 0
const running = state => !state.paused && (
  state.phase === 'warmup' || (state.phase === 'cooldown' && state.cooldown?.begun) ||
  (state.phase === 'working' && state.row?.mode !== 'reps')
)

// A briefing and the three beats are outside the work clock. An actual Web
// Audio start, never a deadline guessed from the text, authorizes Go.
export default function useHandsFreeSets(options) {
  const latest = useRef(options)
  latest.current = options
  const engine = useRef(null)
  const previous = useRef(null)
  const [status, setStatus] = useState('off')
  const [delivery, setDelivery] = useState(null)
  const [solo, chooseSolo] = useState(pauseDuringSpeech)
  const [output, setOutput] = useState(audioMode)
  const [stage, setStage] = useState(null)
  const [round, setRound] = useState(false)
  const [selectedVoice, selectVoice] = useState(getCoachVoice)

  function setSolo(value) {
    chooseSolo(value)
    saveMusicPreference(value)
  }

  function setVoice(id) {
    if (id === selectedVoice || !COACH_VOICES.some(v => v.id === id)) return
    cancel()
    selectVoice(id)
    saveCoachVoice(id)
    engine.current?.player.setVoice(id)
  }

  function cancel() {
    const voice = engine.current
    if (!voice) return
    clearTimeout(voice.timeout)
    voice.sequence++
    voice.player.cancel()
    voice.busy = false
    voice.preparing = false
    setDelivery(null)
    setStage(null)
  }

  function release(nextStatus, interrupt = false) {
    const voice = engine.current
    if (!voice) return
    cancel()
    engine.current = null
    previous.current = null
    if (voice.armed) {
      if (interrupt) voice.interrupt?.()
      voice.setHandsFreeSession(null)
    }
    voice.player.dispose()
    setRound(false)
    setStatus(nextStatus)
  }

  async function enable(launch) {
    if (engine.current) return
    setOutput(audioMode())
    const initial = latest.current
    if (!canPlay(initial)) return
    const { interrupt, setHandsFreeSession, drill, sessionId } = initial
    const voice = { drillId: drill?.id, armed: false, interrupt, setHandsFreeSession, sequence: 0 }
    const onInterrupted = () => {
      if (engine.current === voice) release('interrupted', true)
    }
    const prepared = launch?.take(onInterrupted)
    if (launch && !prepared) return
    voice.player = prepared?.player ?? createFieldVoice({ onInterrupted })
    voice.player.setVoice?.(selectedVoice)
    engine.current = voice
    setStatus('loading')
    try {
      // Unlock audio in the gesture, and stop a live clock immediately. Slow
      // phones must not spend the first set downloading or decoding speech.
      const ready = prepared?.ready ?? voice.player.enable()
      const stopClock = running(initial)
      voice.opening = stopClock || (prepared && initial.phase === 'warmup')
      const [loaded] = await Promise.all([ready, stopClock && interrupt?.({ enabling: true })])
      if (loaded === false) throw new Error('Voice unavailable')
      if (engine.current !== voice) return
      const current = latest.current
      if (!canPlay(current) || current.drill?.id !== voice.drillId || current.sessionId !== sessionId ||
          current.row?.id !== initial.row?.id) return release('off')
      voice.armed = true
      setHandsFreeSession(sessionId, voice.drillId)
      setStatus('on')
    } catch {
      if (engine.current === voice) release('error')
    }
  }

  function toggle() {
    if (engine.current) return release('off')
    return enable()
  }

  function speak(voice, cue, { onPlay, onEnd, budget, beats, continuing } = {}) {
    if (!cue || (cue.optional && voice.busy)) return
    const token = ++voice.sequence
    const active = () => engine.current === voice && token === voice.sequence
    voice.busy = true
    setDelivery('pending')
    const ended = () => {
      if (!active()) return
      voice.busy = false
      setDelivery(null)
      onEnd?.()
    }
    void voice.player.speak(cue.text, ended, {
      sound: cue.sound, shortText: cue.shortText, maxSeconds: budget, solo,
      continuing, beats,
      onModeChange: mode => { if (active()) setOutput(mode) },
      onPlay: offset => {
        if (!active()) return
        setDelivery('playing')
        onPlay?.(offset)
      }
    }).catch(() => {
      if (active()) release('error', true)
    })
  }

  function advance(voice, roundComplete = false) {
    const current = latest.current
    const key = identity(current)
    if (engine.current !== voice || !canPlay(current) || voice.advancing === key) return
    voice.advancing = key
    Promise.resolve(current.advance?.({ roundComplete })).then(ok => {
      if (voice.advancing === key) voice.advancing = null
      if (ok === false && engine.current === voice && identity(latest.current) === identity(current))
        release('interrupted', true)
    }).catch(() => { if (engine.current === voice) release('interrupted', true) })
  }

  function prepare(voice, { replay = false, resume = false } = {}) {
    const state = latest.current
    if (!voice?.armed || !canPlay(state) || voice.advancing === identity(state)) return
    cancel()
    const key = identity(state)
    voice.preparing = true
    const valid = () => engine.current === voice && voice.preparing &&
      canPlay(latest.current) && identity(latest.current) === key
    function delay(action, ms) {
      const due = performance.now() + ms
      // WebKit's audio clock can fall behind the wall clock under load.
      // Wait out the missing audio time so consecutive beats never crowd.
      const audioDue = voice.player.playbackMs() + ms
      function check() {
        if (!valid() || performance.now() - due > 1000) return cancel()
        const remaining = audioDue - voice.player.playbackMs()
        if (remaining > 15) {
          voice.timeout = setTimeout(check, remaining)
          return
        }
        action()
      }
      voice.timeout = setTimeout(check, ms)
    }
    function beat(index) {
      if (!valid()) return
      const grouped = output === 'android'
      speak(voice, { text: countIn[index] }, {
        beats: grouped ? countIn : undefined,
        continuing: !grouped && index < countIn.length - 1,
        onPlay: (offset = 0) => {
          if (!valid()) return cancel()
          const step = index + offset
          if (step < countIn.length - 1) {
            setStage(3 - step)
            if (!grouped) delay(() => beat(step + 1), 1000)
            return
          }
          voice.preparing = false
          voice.started = key
          setStage('go')
          advance(voice)
          voice.timeout = setTimeout(() => setStage(null), 850)
        }
      })
    }
    setStage('listen')
    let beatsReady
    speak(voice, coachIntro(state, { replay, resume }), {
      continuing: true,
      onEnd: () => {
        const sequence = voice.sequence
        const start = ok => {
          if (sequence !== voice.sequence || !valid()) return
          if (ok === false) return release('error', true)
          delay(() => beat(0), 350)
        }
        if (beatsReady) beatsReady.then(start)
        else start(true)
      }
    })
    // Generate the count while the instructions play. Never start a slow,
    // uneven countdown or fill gaps with a different voice.
    beatsReady = voice.player.prime?.(startCues(state))
    // Use the warm-up itself to prepare the first drill. The optional line
    // must never delay the warm-up countdown or start playback on its own.
    if (state.phase === 'warmup') voice.player.prime?.(upcomingCoachLines(state))
  }

  function replay() {
    const voice = engine.current
    const current = latest.current
    if (!voice?.armed || !canPlay(current) || voice.advancing) return
    if (voice.preparing) return prepare(voice, { replay: true })
    if (running(current)) {
      // Repeat is a real break. The same remaining seconds resume on Go.
      cancel()
      voice.replay = true
      void current.interrupt?.()
      return
    }
    speak(voice, coachCue(previous.current, current, { replay: true }))
  }

  useEffect(() => {
    let mounted = true
    if (options.audioLaunch) queueMicrotask(() => {
      if (mounted) void enable(options.audioLaunch)
    })
    const hide = () => release('off', true)
    const visibility = () => { if (document.visibilityState !== 'visible') hide() }
    window.addEventListener('pagehide', hide)
    document.addEventListener('visibilitychange', visibility)
    return () => {
      mounted = false
      window.removeEventListener('pagehide', hide)
      document.removeEventListener('visibilitychange', visibility)
      release('off', true)
    }
  }, [options.sessionId])

  const { phase, paused, seconds, row, drill, blocked, available, saved, finishing } = options
  const wholeElapsed = Math.floor(elapsed(options))
  useEffect(() => {
    const voice = engine.current
    if (!voice) return
    if (finishing) return cancel()
    if (!available && !saved) return release('off', true)
    if (!voice.armed || status !== 'on') return
    if (voice.drillId !== drill?.id && !saved) {
      voice.drillId = drill?.id
      voice.setHandsFreeSession(options.sessionId, voice.drillId)
    }
    const last = previous.current
    const current = { ...latest.current, blocked: blocked || !visible() }
    const entering = !last || identity(last) !== identity(current)
    if (entering) {
      voice.round = openRound(current) && !['rest', 'complete'].includes(phase) && wholeElapsed < COACH_ROUND_SECONDS
      setRound(voice.round)
    }
    if (voice.round) {
      current.seconds = Math.max(0, COACH_ROUND_SECONDS - wholeElapsed)
      current.totalSeconds = COACH_ROUND_SECONDS
    }
    previous.current = current
    if (saved) {
      if (current.completedCount !== current.totalCount || current.saveError) return release('off')
      return speak(voice, coachCue(last, current), { onEnd: () => release('off') })
    }
    if (current.blocked) return cancel()
    if (phase === 'complete' || (running(current) && current.seconds === 0 && (voice.round || interval(current)))) {
      cancel()
      return advance(voice, voice.round)
    }
    if (voice.opening || voice.replay) {
      if (running(current)) return // wait for the pause transaction to render
      const replay = !!voice.replay
      voice.opening = voice.replay = false
      if (phase === 'ready' || paused) return prepare(voice, { replay })
    }
    if (paused) {
      if (!last?.paused || entering) cancel()
      return
    }
    if (phase === 'ready' && entering) {
      // Explicitly pausing, undoing or closing a help sheet never authorizes
      // a fresh clock. A completed row, rest or warm-up does.
      const handoff = !last || ['rest', 'warmup'].includes(last.phase) ||
        current.completedCount > last.completedCount || last.drill?.id !== drill?.id
      if (!handoff) return cancel()
      if (row?.mode === 'reps') return advance(voice)
      if (row?.mode !== 'watch') return prepare(voice)
    }
    if (phase === 'cooldown' && entering && !current.cooldown?.begun) return prepare(voice)
    if (voice.preparing && entering) cancel()
    const cue = coachCue(last, current)
    speak(voice, cue, { budget: current.seconds > 0 ? current.seconds : Infinity })
    if ((entering || last?.paused) && !paused)
      voice.player.prime?.(upcomingCoachLines(current))
  }, [phase, paused, seconds, row?.id, drill?.id, blocked, available, status, finishing, saved,
    options.cooldown?.begun, wholeElapsed])

  return {
    status, toggle, cancel, replay, solo, setSolo, stage, round,
    speaking: delivery === 'playing', waiting: delivery === 'pending',
    voice: selectedVoice, setVoice, audioMode: output,
    preparing: stage != null && stage !== 'go',
    resume: () => prepare(engine.current, {
      // A partially worked row may predate the coach. Always explain it
      // once before using the brief reminder on subsequent resumes.
      resume: engine.current?.started === identity(latest.current) && elapsed(latest.current) > 0
    })
  }
}
