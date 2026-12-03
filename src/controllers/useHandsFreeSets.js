import { useEffect, useRef, useState } from 'react'
import { createFieldVoice } from '../lib/field-voice.js'
import { nextDrillPrompt, spokenSetCue } from '../domain/field-cues.js'

export default function useHandsFreeSets(options) {
  const latest = useRef(options)
  latest.current = options
  const engine = useRef(null)
  const previous = useRef(null)
  const [status, setStatus] = useState('off')

  function release(nextStatus, interrupt = false) {
    const voice = engine.current
    engine.current = null
    previous.current = null
    if (voice?.armed) {
      voice.setHandsFreeSession(null)
      if (interrupt) voice.interrupt?.()
    }
    voice?.player.dispose()
    setStatus(nextStatus)
  }
  const toggle = async () => {
    if (engine.current) {
      const finishing = engine.current.finishing
      release('off')
      if (!finishing) return
    }
    if (!latest.current.available || document.visibilityState !== 'visible') return
    const { interrupt, setHandsFreeSession, drill } = latest.current
    const handle = { drillId: drill.id, armed: false, player: null, interrupt, setHandsFreeSession }
    handle.player = createFieldVoice({ onInterrupted: () => {
      if (engine.current === handle) release('interrupted', true)
    } })
    engine.current = handle
    setStatus('loading')
    try {
      await handle.player.enable()
      if (engine.current !== handle) return
      const current = latest.current
      if (!current.available || current.drill?.id !== handle.drillId || current.blocked || document.visibilityState !== 'visible' ||
          !['ready', 'working', 'rest'].includes(current.phase)) {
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

  useEffect(() => {
    const hide = () => {
      if (engine.current) release('off', true)
    }
    const visibility = () => { if (document.visibilityState !== 'visible') hide() }
    window.addEventListener('pagehide', hide)
    document.addEventListener('visibilitychange', visibility)
    return () => {
      window.removeEventListener('pagehide', hide)
      document.removeEventListener('visibilitychange', visibility)
      release('off', true)
    }
  }, [options.sessionId])
  useEffect(() => {
    if (engine.current && !options.available) release('off', true)
  }, [options.available])

  const { phase, paused, seconds, row, drill, blocked } = options
  useEffect(() => {
    const handle = engine.current
    if (!handle) return
    if (handle.finishing) {
      if (blocked || phase !== handle.finalPhase || row?.id !== handle.finalRow) release('off')
      return
    }
    if (!handle.armed || status !== 'on') return
    const current = {
      phase, seconds: Math.ceil(seconds), paused, row, drill,
      blocked: blocked || document.visibilityState !== 'visible' || !!document.querySelector('dialog[open]')
    }
    const leavingDrill = drill?.id !== handle.drillId
    const finished = ['complete', 'cooldown', 'review'].includes(phase)
    if (leavingDrill || finished) {
      handle.armed = false
      handle.finishing = true
      handle.finalPhase = phase
      handle.finalRow = row?.id
      handle.setHandsFreeSession(null)
      previous.current = null
      setStatus('off')
      const end = () => { if (engine.current === handle) release('off') }
      if (current.blocked) return end()
      const handoff = leavingDrill && drill
        ? `${phase === 'rest' ? 'Rest. ' : ''}${nextDrillPrompt(drill)}`
        : spokenSetCue(null, current)
      if (handoff) void handle.player.speak(handoff, end).catch(end)
      else end()
      return
    }
    const cue = spokenSetCue(previous.current, current)
    previous.current = current
    if (current.paused || current.blocked) {
      handle.player.cancel()
    } else if (cue) {
      void handle.player.speak(cue).catch(() => {
        if (engine.current === handle) release('interrupted', true)
      })
    }
  }, [phase, paused, seconds, row?.id, drill?.id, blocked, status])

  useEffect(() => {
    if (status === 'on') engine.current?.player.prime?.(['Three.', 'Two.', 'One.'])
  }, [status])

  const cancel = () => {
    if (engine.current?.finishing) release('off')
    else engine.current?.player.cancel()
  }
  return { status, toggle, cancel }
}
