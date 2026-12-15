// @vitest-environment happy-dom

import { describe, expect, it, vi, afterEach } from 'vitest'
import { act, render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react'
import FieldControls from './FieldControls.jsx'
import AudioCoach, { CoachLead } from './AudioCoach.jsx'
import { getCoachVoice, saveCoachVoice } from '../lib/coach-voices.js'
import { fieldCue } from '../domain/field-cues.js'
const state = { phase: 'working', paused: false, visible: true, countdown: true, seconds: 4, identity: 'set1' }
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})
describe('field cues', () => {
  it('ticks final seconds once, without catching up missed ticks or changed sets', () => {
    expect(fieldCue(state, { ...state, seconds: 3 })).toBe('count')
    expect(fieldCue(state, state)).toBeNull()
    expect(fieldCue(state, { ...state, seconds: 1 })).toBeNull()
    expect(fieldCue(state, { ...state, seconds: 3, identity: 'set2' })).toBeNull()
  })
  it('suppresses hidden, paused and initial cues', () => {
    expect(fieldCue(null, state)).toBeNull()
    expect(fieldCue(state, { ...state, seconds: 3, visible: false })).toBeNull()
    expect(fieldCue(state, { ...state, seconds: 3, paused: true })).toBeNull()
    expect(fieldCue({ ...state, visible: false }, state)).toBeNull()
  })
  it('distinguishes work, rest and return-to-phone cues', () => {
    expect(fieldCue({ ...state, phase: 'ready' }, state)).toBe('work')
    expect(fieldCue(state, { ...state, phase: 'rest' })).toBe('rest')
    expect(fieldCue(state, { ...state, phase: 'review' })).toBe('end')
    expect(fieldCue({ ...state, phase: 'rest' }, { ...state, phase: 'ready' })).toBe('end')
  })
})
describe('screen awake lifecycle', () => {
  it('requests only on opt-in and releases on completion', async () => {
    const held = { release: vi.fn().mockResolvedValue(), addEventListener: vi.fn() }
    const request = vi.fn().mockResolvedValue(held)
    vi.stubGlobal('navigator', { wakeLock: { request } })
    const props = { ...state, large: false, onLarge: vi.fn(), active: true }
    const view = render(<FieldControls {...props} />)
    expect(request).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Field settings' }))
    fireEvent.click(screen.getByRole('button', { name: 'Keep screen awake' }))
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('Screen kept awake'))
    expect(request).toHaveBeenCalledWith('screen')
    view.rerender(<FieldControls {...props} active={false} />)
    expect(held.release).toHaveBeenCalledOnce()
  })
  it('releases a pending request resolved after unmount', async () => {
    let resolve
    const release = vi.fn().mockResolvedValue()
    vi.stubGlobal('navigator', {
      wakeLock: {
        request: () =>
          new Promise((done) => {
            resolve = done
          })
      }
    })
    const view = render(<FieldControls {...state} active onLarge={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: 'Field settings' }))
    fireEvent.click(screen.getByRole('button', { name: 'Keep screen awake' }))
    view.unmount()
    resolve({ release })
    await waitFor(() => expect(release).toHaveBeenCalledOnce())
  })
  it('reports unsupported and denied requests accurately', async () => {
    vi.stubGlobal('navigator', {})
    const view = render(<FieldControls {...state} active onLarge={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: 'Field settings' }))
    fireEvent.click(screen.getByRole('button', { name: 'Keep screen awake' }))
    expect(screen.getByRole('status').textContent).toContain('unsupported')
    view.unmount()
    vi.stubGlobal('navigator', { wakeLock: { request: vi.fn().mockRejectedValue(new Error('denied')) } })
    render(<FieldControls {...state} active onLarge={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: 'Field settings' }))
    fireEvent.click(screen.getByRole('button', { name: 'Keep screen awake' }))
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('unavailable'))
  })
})

describe('browser resource cleanup', () => {
  it('releases while hidden and reacquires only after returning', async () => {
    let visibility = 'visible'
    const getter = vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility)
    const held = { release: vi.fn().mockResolvedValue(), addEventListener: vi.fn() }
    const request = vi.fn().mockResolvedValue(held)
    vi.stubGlobal('navigator', { wakeLock: { request } })
    render(<FieldControls {...state} active onLarge={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: 'Field settings' }))
    fireEvent.click(screen.getByRole('button', { name: 'Keep screen awake' }))
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('Screen kept awake'))
    visibility = 'hidden'
    fireEvent(document, new Event('visibilitychange'))
    expect(held.release).toHaveBeenCalledOnce()
    expect(request).toHaveBeenCalledOnce()
    visibility = 'visible'
    fireEvent(document, new Event('visibilitychange'))
    await waitFor(() => expect(request).toHaveBeenCalledTimes(2))
    getter.mockRestore()
  })
  it('unlocks audio only on a tap, cancels queued tones when hidden and closes on exit', async () => {
    const oscillators = []
    const context = {
      state: 'running',
      currentTime: 0,
      destination: {},
      resume: vi.fn().mockResolvedValue(),
      close: vi.fn().mockResolvedValue(),
      createOscillator: () => {
        const tone = { frequency: {}, connect: vi.fn(), disconnect: vi.fn(), start: vi.fn(), stop: vi.fn() }
        oscillators.push(tone)
        return tone
      },
      createGain: () => ({
        connect: vi.fn(),
        disconnect: vi.fn(),
        gain: { setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() }
      })
    }
    const Audio = vi.fn(function () {
      return context
    })
    vi.stubGlobal('AudioContext', Audio)
    const view = render(<FieldControls {...state} active onLarge={() => {}} />)
    expect(Audio).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Field settings' }))
    fireEvent.click(screen.getByRole('button', { name: 'Audible cues' }))
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('Sound ready'))
    expect(oscillators).toHaveLength(2)
    fireEvent(document, new Event('visibilitychange'))
    expect(oscillators[0].stop).toHaveBeenCalledTimes(2)
    fireEvent.click(screen.getByRole('button', { name: 'Audible cues' }))
    expect(screen.getByRole('status').textContent).toContain('Sound off')
    view.unmount()
    expect(context.close).toHaveBeenCalledOnce()
  })
})

describe('hands-free field settings', () => {
  it.each([false, true])('sets the other audio preference silently with spoken=%s', spoken => {
    const blocked = vi.fn(() => { throw new Error('The picker must stay silent') })
    vi.stubGlobal('AudioContext', blocked)
    vi.stubGlobal('Audio', blocked)
    const coach = { audioMode: 'session', setSolo: vi.fn(), setVoice: blocked, replay: blocked, toggle: blocked }
    const view = render(<FieldControls {...state} spoken={spoken} coach={coach} />)
    fireEvent.click(screen.getByRole('button', { name: 'Field settings' }))
    const group = screen.getByRole('group', { name: 'Music & podcasts' })
    expect(group.textContent).toContain('While coach speaks')
    expect(group.textContent).toContain('Your phone and app')
    const pause = screen.getByRole('radio', { name: 'Pause' })
    const mix = screen.getByRole('radio', { name: 'Mix' })
    expect(pause.checked).toBe(true)
    expect(pause.name).not.toBe(screen.getByRole('radio', { name: 'Max' }).name)
    fireEvent.click(mix)
    expect(coach.setSolo).toHaveBeenCalledWith(false)
    view.rerender(<FieldControls {...state} spoken={spoken} coach={{ ...coach, solo: false }} />)
    expect(mix.checked).toBe(true)
    fireEvent.click(pause)
    expect(coach.setSolo).toHaveBeenLastCalledWith(true)
    expect(blocked).not.toHaveBeenCalled()
  })

  it.each([
    ['android', /Music and podcasts may get quieter/],
    ['system', /Your phone controls other audio/]
  ])('shows only a hint during speech on %s', (audioMode, hint) => {
    const coach = { audioMode, solo: true, setSolo: vi.fn() }
    const view = render(<FieldControls {...state} coach={coach} />)
    fireEvent.click(screen.getByRole('button', { name: 'Field settings' }))
    expect(screen.queryByText(hint)).toBeNull()
    expect(screen.queryByRole('radio', { name: 'Pause' })).toBeNull()
    view.rerender(<FieldControls {...state} spoken coach={coach} />)
    expect(screen.getByText(hint)).toBeTruthy()
    expect(screen.queryByRole('group', { name: 'Music & podcasts' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Pause music for cues' })).toBeNull()
    expect(coach.setSolo).not.toHaveBeenCalled()
  })

  it.each(['off', 'on'])('selects a voice silently with coach %s', status => {
    const blocked = vi.fn(() => { throw new Error('No audio or downloads during setup') })
    vi.stubGlobal('AudioContext', blocked)
    vi.stubGlobal('speechSynthesis', { speak: blocked })
    vi.stubGlobal('fetch', blocked)
    const coach = { status, voice: 'max', setVoice: vi.fn(), replay: blocked, toggle: blocked }
    const props = { ...state, active: true, spoken: status === 'on', onLarge: vi.fn() }
    const view = render(<FieldControls {...props} coach={coach} />)
    expect(screen.queryByRole('radio')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Field settings' }))
    expect(screen.getByRole('group', { name: 'Coach voice' }).textContent)
      .toContain(status === 'on' ? 'Changes on next cue' : 'MB on first use')
    expect(screen.getByRole('radio', { name: 'Max' }).checked).toBe(true)
    fireEvent.click(screen.getByRole('radio', { name: 'Danny' }))
    expect(coach.setVoice).toHaveBeenCalledWith('danny')
    view.rerender(<FieldControls {...props} coach={{ ...coach, voice: 'danny' }} />)
    expect(screen.getByRole('radio', { name: 'Danny' }).checked).toBe(true)
    expect(screen.getByRole('radio', { name: 'Max' }).checked).toBe(false)
    fireEvent.click(screen.getByRole('radio', { name: 'Serena' }))
    expect(coach.setVoice).toHaveBeenLastCalledWith('serena')
    expect(blocked).not.toHaveBeenCalled()
  })
  it('defaults to Max and never persists an unknown voice', () => {
    let value = 'old-voice'
    vi.stubGlobal('localStorage', { getItem: () => value, setItem: (_, id) => { value = id } })
    expect(getCoachVoice()).toBe('max')
    expect(saveCoachVoice('serena')).toBe(true)
    expect(saveCoachVoice('bad-id')).toBe(false)
    expect(getCoachVoice()).toBe('serena')
  })
  it('tolerates a phone that blocks storage', () => {
    const blocked = () => { throw new Error('Storage disabled') }
    vi.stubGlobal('localStorage', { getItem: blocked, setItem: blocked })
    expect(getCoachVoice()).toBe('max')
    expect(saveCoachVoice('danny')).toBe(false)
  })
  it('labels a slow cue without claiming it is playing or flashing on quick cues', () => {
    vi.useFakeTimers()
    const controls = (waiting, speaking) => {
      const coach = { status: 'on', voice: 'max', stage: 'listen', waiting, speaking }
      return <><AudioCoach coach={coach} timed /><CoachLead coach={coach} seconds={45} /></>
    }
    const view = render(controls(true, false))
    expect(screen.getByText('Wait for Go')).toBeTruthy()
    act(() => vi.advanceTimersByTime(399))
    expect(screen.queryByText('Preparing…')).toBeNull()
    act(() => vi.advanceTimersByTime(1))
    expect(screen.getByText('Preparing…')).toBeTruthy()
    expect(view.container.querySelector('[data-speaking]')).toBeNull()
    expect(screen.getByText('0:45')).toBeTruthy()
    view.rerender(controls(false, true))
    expect(screen.getByText('Listen · Timer stopped')).toBeTruthy()
    expect(view.container.querySelector('[data-speaking]')).toBeTruthy()
    expect(screen.getByText('Auto')).toBeTruthy()
    view.rerender(controls(true, false))
    view.rerender(controls(false, false))
    act(() => vi.advanceTimersByTime(1000))
    expect(screen.queryByText('Preparing…')).toBeNull()
  })

  it('names the loading voice, keeps the full target visible and allows cancellation', () => {
    const coach = { status: 'loading', voice: 'serena', toggle: vi.fn() }
    render(<><AudioCoach coach={coach} timed /><CoachLead coach={coach} seconds={30} /></>)
    expect(screen.getByText('Loading Serena…')).toBeTruthy()
    expect(screen.getByText('Wait for Go')).toBeTruthy()
    expect(screen.getByText('0:30')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(coach.toggle).toHaveBeenCalledOnce()
  })
  it('shares one wake lock with the manual preference and releases it on exit', async () => {
    const lock = { release: vi.fn().mockResolvedValue(), addEventListener: vi.fn() }
    const request = vi.fn().mockResolvedValue(lock)
    vi.stubGlobal('navigator', { wakeLock: { request } })
    const props = { ...state, active: true, onLarge: vi.fn() }
    const view = render(<FieldControls {...props} />)
    fireEvent.click(screen.getByRole('button', { name: 'Field settings' }))
    fireEvent.click(screen.getByRole('button', { name: 'Keep screen awake' }))
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('Screen kept awake'))
    view.rerender(<FieldControls {...props} spoken />)
    expect(request).toHaveBeenCalledOnce()
    expect(screen.queryByRole('button', { name: 'Keep screen awake' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Audible cues' })).toBeNull()
    view.rerender(<FieldControls {...props} spoken={false} />)
    expect(screen.getByRole('button', { name: 'Keep screen awake' }).getAttribute('aria-pressed')).toBe('true')
    expect(lock.release).not.toHaveBeenCalled()
    view.unmount()
    expect(lock.release).toHaveBeenCalledOnce()
  })
  it('automatically requests the screen only while spoken sets are enabled', async () => {
    const lock = { release: vi.fn().mockResolvedValue(), addEventListener: vi.fn() }
    const request = vi.fn().mockResolvedValue(lock)
    vi.stubGlobal('navigator', { wakeLock: { request } })
    const props = { ...state, active: true, onLarge: vi.fn() }
    const view = render(<FieldControls {...props} spoken />)
    await waitFor(() => expect(request).toHaveBeenCalledOnce())
    view.rerender(<FieldControls {...props} spoken={false} />)
    await waitFor(() => expect(lock.release).toHaveBeenCalledOnce())
  })
})
