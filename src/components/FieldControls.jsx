import { useEffect, useId, useRef, useState } from 'react'

import Icon from './Icon.jsx'
import Dialog from './Dialog.jsx'
import { fieldCue } from '../domain/field-cues.js'
import { COACH_VOICES } from '../lib/coach-voices.js'
import '../styles/coach-voices.css'

const audioOptions = [{ id: 'pause', name: 'Pause' }, { id: 'mix', name: 'Mix' }]

function CoachPicker({ title, hint, options, value, onChange, note }) {
  const group = useId()
  const selected = options.find(option => option.id === value) ?? options[0]
  return (
    <fieldset className="pb-voice-picker" aria-labelledby={group}
      aria-describedby={note ? group + '-hint ' + group + '-note' : group + '-hint'}>
      <legend>
        <span id={group}>{title}</span>
        <small id={group + '-hint'}>{hint}</small>
      </legend>
      <div className="pb-voice-options">
        {options.map(({ id, name }) => (
          <label key={id}>
            <input type="radio" name={group} value={id} checked={id === selected.id}
              onChange={() => onChange(id)} />
            <span>{id === selected.id && <Icon name="check" size={15} />}{name}</span>
          </label>
        ))}
      </div>
      {note && <small id={group + '-note'} className="pb-music-note">{note}</small>}
    </fieldset>
  )
}

export default function FieldControls({ large, onLarge, onOpen, spoken = false, coach, phase, paused, seconds, countdown, identity, active }) {
  const [open, setOpen] = useState(false)
  const [sound, setSound] = useState(false)
  const [audioStatus, setAudioStatus] = useState('Sound off')
  const [awake, setAwake] = useState(false)
  const [wakeStatus, setWakeStatus] = useState('Screen awake off')
  const wakeFailed = /unavailable|unsupported|released/i.test(wakeStatus)
  const keepAwake = awake || spoken
  const audio = useRef(null)
  const previous = useRef(null)
  const tones = useRef(new Set())
  const stopTones = () => {
    for (const oscillator of tones.current) oscillator.stop()
    tones.current.clear()
  }
  const visible = () => document.visibilityState === 'visible'
  const play = (kind) => {
    const context = audio.current
    if (!context || context.state !== 'running' || !visible()) return
    const notes =
      kind === 'count' ? [660] : kind === 'work' ? [660, 880] : kind === 'rest' ? [440, 330] : [880, 880, 880]
    notes.forEach((frequency, index) => {
      const oscillator = context.createOscillator(),
        gain = context.createGain()
      const start = context.currentTime + index * 0.19
      oscillator.frequency.value = frequency
      gain.gain.setValueAtTime(0, start)
      gain.gain.linearRampToValueAtTime(0.18, start + 0.01)
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.14)
      oscillator.connect(gain)
      gain.connect(context.destination)
      tones.current.add(oscillator)
      oscillator.start(start)
      oscillator.stop(start + 0.15)
      oscillator.onended = () => {
        tones.current.delete(oscillator)
        oscillator.disconnect()
        gain.disconnect()
      }
    })
  }
  const toggleSound = async () => {
    if (sound) {
      stopTones()
      if (audio.current) audio.current.onstatechange = null
      setSound(false)
      setAudioStatus('Sound off')
      return
    }
    try {
      const Audio = window.AudioContext || window.webkitAudioContext
      if (!Audio) throw new Error('unsupported')
      const context = audio.current || new Audio()
      audio.current = context
      context.onstatechange = () => {
        if (context.state !== 'running') stopTones()
        setAudioStatus(context.state === 'running' ? 'Sound ready' : 'Sound suspended — turn off and on to retry')
      }
      await context.resume()
      if (audio.current !== context) return
      setSound(true)
      setAudioStatus(context.state === 'running' ? 'Sound ready' : 'Sound suspended — turn off and on to retry')
      play('work')
    } catch {
      setAudioStatus('Sound unavailable — try again')
    }
  }
  useEffect(
    () => () => {
      const context = audio.current
      audio.current = null
      if (context) {
        context.onstatechange = null
        context.close().catch(() => {})
      }
    },
    []
  )
  useEffect(() => {
    const reset = () => {
      stopTones()
      previous.current = null
    }
    document.addEventListener('visibilitychange', reset)
    return () => document.removeEventListener('visibilitychange', reset)
  }, [])
  useEffect(() => {
    const current = { phase, paused, seconds: Math.ceil(seconds), countdown, identity, visible: visible() }
    const cue = fieldCue(previous.current, current)
    if (sound && !spoken && active && cue) play(cue)
    previous.current = current
  }, [sound, spoken, active, phase, paused, seconds, countdown, identity])
  useEffect(() => {
    let disposed = false,
      lock = null,
      pending = false
    const release = () => {
      const held = lock
      lock = null
      held?.release().catch(() => {})
    }
    const request = async () => {
      if (disposed || pending || lock || !visible() || !keepAwake || !active) return
      if (!navigator.wakeLock?.request) {
        setWakeStatus('Screen awake unsupported')
        return
      }
      pending = true
      try {
        const held = await navigator.wakeLock.request('screen')
        if (disposed || !visible()) {
          await held.release()
          return
        }
        lock = held
        setWakeStatus('Screen kept awake')
        held.addEventListener('release', () => {
          if (lock === held) {
            lock = null
            if (!disposed) setWakeStatus('Screen awake released — turn off and on to retry')
          }
        })
      } catch {
        if (!disposed) setWakeStatus('Screen awake unavailable — turn off and on to retry')
      } finally {
        pending = false
      }
    }
    const visibility = () => {
      if (visible()) request()
      else {
        release()
        if (!disposed && keepAwake) setWakeStatus('Screen awake paused while hidden')
      }
    }
    setWakeStatus(keepAwake && active ? 'Requesting screen awake…' : 'Screen awake off')
    request()
    document.addEventListener('visibilitychange', visibility)
    return () => {
      disposed = true
      release()
      document.removeEventListener('visibilitychange', visibility)
    }
  }, [keepAwake, active])
  return (
    <>
      <button className="pb-field-trigger" type="button" aria-label="Field settings" title="Field settings"
        aria-haspopup="dialog" aria-expanded={open} onClick={event => {
          // Safari leaves focus on the rep counter after a touch.
          event.currentTarget.focus({ preventScroll: true })
          onOpen?.()
          setOpen(true)
        }}>
        <Icon name="settings" size={19} />
      </button>
      {open && (
        <Dialog title="Field settings" className="pb-field-dialog" onClose={() => setOpen(false)}>
          {typeof coach?.setVoice === 'function' && (
            <CoachPicker title="Coach voice" options={COACH_VOICES} value={coach.voice} onChange={coach.setVoice}
              hint={coach.status === 'on' ? 'Changes on next cue' : '~34 MB on first use'} />
          )}
          {coach?.audioMode === 'session' && (
            <CoachPicker title="Music & podcasts" hint="While coach speaks" options={audioOptions}
              value={coach.solo === false ? 'mix' : 'pause'} onChange={id => coach.setSolo(id === 'pause')}
              note="Your phone and app decide if playback pauses or gets quieter." />
          )}
          {spoken && coach?.audioMode === 'android' && (
            <p className="pb-music-note">Music and podcasts may get quieter while the coach speaks.</p>
          )}
          {spoken && coach?.audioMode === 'system' && (
            <p className="pb-music-note">Your phone controls other audio while the coach speaks.</p>
          )}
          <div className="pb-field-options">
            {onLarge && <button
              type="button"
              aria-label="Large display"
              title="Large display"
              aria-pressed={large}
              onClick={() => onLarge(!large)}
            >
              <Icon name="expand" /> Large display
            </button>}
            {!spoken && <button type="button" aria-label="Audible cues" title="Audible cues" aria-pressed={sound} onClick={toggleSound}>
              <Icon name={sound ? 'volume' : 'muted'} /> Audible cues
            </button>}
            {!spoken && <button
              type="button"
              aria-label="Keep screen awake"
              title="Keep screen awake"
              aria-pressed={keepAwake}
              disabled={!active}
              onClick={() => setAwake(!awake)}
            >
              <svg
                className="qt-icon"
                width="22"
                height="22"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.7"
                aria-hidden="true"
              >
                <rect x="6" y="2" width="12" height="20" rx="2" />
                <circle cx="12" cy="11" r="3" />
                <path d="M10 19h4" />
              </svg> Keep screen awake
            </button>}
          </div>
          <p
            role="status"
            className={
              wakeFailed || (!spoken && /unavailable|suspended/i.test(audioStatus))
                ? undefined
                : 'qt-visually-hidden'
            }
          >
            {spoken
              ? wakeFailed ? 'Keep your screen on. This phone may lock during practice.' : wakeStatus
              : `${audioStatus} · ${wakeStatus}`}
          </p>
          {spoken ? (
            <p>Keep the app open. Timers start on Go. Rest is automatic.
              Self-paced drills last one minute. Tap Done for reps.</p>
          ) : sound && <p>Keep this page visible for sound.</p>}
        </Dialog>
      )}
    </>
  )
}
