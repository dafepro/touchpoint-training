import { useEffect, useRef, useState } from 'react'
import { createFieldVoice } from '../lib/field-voice.js'
import { coachCue } from '../domain/coach-script.js'

const visible = () => document.visibilityState === 'visible' && !document.querySelector('dialog[open]')
const setupSeconds = 15

// A new timer can start only after an observed finish or rest. A selection,
// interruption, unfinished set or resumed session always waits for a tap.
function canLeadIn(previous, current) {
  if (!previous || previous.paused || previous.blocked || current.blocked ||
      current.phase !== 'ready' || current.row?.mode !== 'time' || current.row.status !== 'pending') return false
  if (previous.phase === 'rest')
    return previous.row?.id === current.row.id && previous.seconds <= 2
  return previous.phase === 'working' && previous.row?.mode === 'time' &&
    previous.seconds <= 2 && previous.drill.id !== current.drill.id &&
    current.completedCount === previous.completedCount + 1
}

function speechBudget(current) {
  const seconds = current.seconds
  if (current.paused || seconds == null || seconds <= 0) return Infinity
  // A short opening must yield to the first countdown tick. Spoken numbers
  // get their own one-second budget from the cue planner.
  return seconds > 3 ? seconds - 3 : 0.9
}

export default function useHandsFreeSets(options) {
  const latest = useRef(options)
  latest.current = options
  const engine = useRef(null)
  const previous = useRef(null)
  const [status, setStatus] = useState('off')
  const [speaking, setSpeaking] = useState(false)
  const [autoAdvance, setAutoAdvance] = useState(false)
  const [solo, setSolo] = useState(false)
  const [leadIn, setLeadIn] = useState(null)

  function cancel() {
    const voice = engine.current
    if (!voice) return
    voice.player.cancel()
    voice.busy = false
    voice.preparing = null
    setSpeaking(false)
    setLeadIn(null)
  }

  function release(nextStatus, interrupt = false) {
    const voice = engine.current
    if (!voice) return
    cancel()
    engine.current = null
    previous.current = null
    if (voice.armed) {
      voice.setHandsFreeSession(null)
      if (interrupt) voice.interrupt?.()
    }
    voice.player.dispose()
    setAutoAdvance(false)
    setStatus(nextStatus)
  }

  async function toggle() {
    if (engine.current) return release('off')
    if (!latest.current.available || !visible()) return
    const { interrupt, setHandsFreeSession, drill } = latest.current
    const handle = { drillId: drill?.id, armed: false, interrupt, setHandsFreeSession }
    handle.player = createFieldVoice({ onInterrupted: () => {
      if (engine.current === handle) release('interrupted', true)
    } })
    engine.current = handle
    setStatus('loading')
    try {
      await handle.player.enable()
      if (engine.current !== handle) return
      const current = latest.current
      if (!current.available || current.drill?.id !== handle.drillId || current.blocked || !visible()) {
        release('off')
        return
      }
      handle.armed = true
      current.setHandsFreeSession(current.sessionId, handle.drillId)
      setStatus('on')
    } catch {
      if (engine.current === handle) release('error')
    }
  }

  function speak(handle, current, cue) {
    if (!cue || (cue.optional && handle.busy)) return
    handle.busy = true
    setSpeaking(true)
    const ended = () => {
      if (engine.current !== handle) return
      handle.busy = false
      setSpeaking(false)
      if (current.saved) release('off')
    }
    void handle.player.speak(cue.text, ended, {
      sound: cue.sound,
      shortText: cue.shortText,
      maxSeconds: cue.maxSeconds ?? speechBudget(current),
      solo
    }).catch(() => {
      if (engine.current === handle) release('interrupted', true)
    })
  }

  function replay() {
    if (engine.current?.preparing) return
    const current = latest.current
    if (!engine.current?.armed || current.blocked || !visible()) return
    speak(engine.current, current, coachCue(previous.current, current, { replay: true }))
  }

  useEffect(() => {
    const hide = () => release('off', true)
    const visibility = () => { if (document.visibilityState !== 'visible') hide() }
    window.addEventListener('pagehide', hide)
    document.addEventListener('visibilitychange', visibility)
    return () => {
      window.removeEventListener('pagehide', hide)
      document.removeEventListener('visibilitychange', visibility)
      release('off', true)
    }
  }, [options.sessionId])

  const { phase, paused, seconds, row, drill, blocked, available, saved, finishing, practiceSeconds } = options
  useEffect(() => {
    const handle = engine.current
    if (!handle) return
    if (finishing) return cancel()
    if (!available && !saved) return release('off', true)
    if (!handle.armed || status !== 'on') return
    if (handle.drillId !== drill?.id && !saved) {
      handle.drillId = drill?.id
      handle.setHandsFreeSession(options.sessionId, handle.drillId)
    }

    const last = previous.current
    const current = { ...latest.current, blocked: blocked || !visible() }
    if (autoAdvance && canLeadIn(last, current)) {
      handle.preparing = row.id
      setLeadIn(setupSeconds)
    }
    if (handle.preparing && (phase !== 'ready' || handle.preparing !== row?.id || current.blocked)) cancel()
    if (handle.preparing) {
      current.autoStart = true
      current.seconds = leadIn ?? setupSeconds
    }
    previous.current = current
    if (current.blocked || (paused && last)) {
      // Re-rendering a paused screen must not interrupt explicit replay.
      if (current.blocked || !last?.paused) cancel()
      return
    }
    if (saved && (current.completedCount !== current.totalCount || current.saveError)) return release('off')
    speak(handle, current, coachCue(last, current))
  }, [phase, paused, seconds, row?.id, drill?.id, blocked, available, status, finishing, saved,
    options.cooldown?.begun, Math.floor(practiceSeconds || 0), autoAdvance, leadIn])

  useEffect(() => {
    if (status === 'on') engine.current?.player.prime?.(['Three.', 'Two.', 'One.'])
  }, [status])

  const preparing = leadIn != null
  useEffect(() => {
    if (!preparing) return
    const handle = engine.current
    let tick = performance.now()
    const deadline = tick + setupSeconds * 1000
    const id = window.setInterval(() => {
      const current = latest.current
      const now = performance.now()
      if (engine.current !== handle || !handle?.preparing) return
      if (!visible() || current.blocked || !current.available || current.phase !== 'ready' ||
          current.row?.id !== handle.preparing || now - tick > 2000) return cancel()
      tick = now
      const remaining = Math.ceil((deadline - now) / 1000)
      if (remaining > 0) setLeadIn(remaining)
      else {
        // The controller persists START before showing the next set. Keep the
        // ready prompt silent during that write instead of asking for a tap.
        window.clearInterval(id)
        current.startNext?.()
      }
    }, 200)
    return () => window.clearInterval(id)
  }, [preparing])

  return { status, toggle, cancel, replay, speaking, autoAdvance, setAutoAdvance, leadIn, solo, setSolo }
}
