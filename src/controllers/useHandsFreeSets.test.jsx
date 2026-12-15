// @vitest-environment happy-dom
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createFieldVoice } from '../lib/field-voice.js'
import useHandsFreeSets from './useHandsFreeSets.js'

vi.mock('../lib/field-voice.js', () => ({ createFieldVoice: vi.fn() }))

function runner(overrides = {}) {
  const initial = {
    sessionId: 'practice-a', available: true, paused: false, blocked: false,
    setHandsFreeSession: vi.fn(), interrupt: vi.fn(), advance: vi.fn(async () => true),
    phase: 'ready', seconds: null, completedCount: 0, totalCount: 2,
    row: { id: 'cones.1.left', setNumber: 1, mode: 'time', side: 'left', target: 30 },
    drill: { id: 'cones', mode: 'time', title: 'Cone touches', instructions: 'Keep the ball close.' },
    ...overrides
  }
  const voice = {
    enable: vi.fn().mockResolvedValue(), speak: vi.fn().mockResolvedValue(),
    playbackMs: () => performance.now(), prime: vi.fn(), cancel: vi.fn(), dispose: vi.fn(), setVoice: vi.fn()
  }
  createFieldVoice.mockReturnValue(voice)
  const view = renderHook(useHandsFreeSets, { initialProps: initial })
  const play = () => act(() => { voice.speak.mock.lastCall[2].onPlay() })
  const end = () => act(() => { voice.speak.mock.lastCall[1]() })
  const lines = () => voice.speak.mock.calls.map(([cue]) => cue)
  const toggle = () => act(() => view.result.current.toggle())
  const update = fields => view.rerender({ ...initial, ...fields })
  return { initial, voice, view, play, end, lines, toggle, update }
}
const tick = ms => act(() => { vi.advanceTimersByTime(ms) })
beforeEach(() => {
  vi.useFakeTimers()
  const storage = new Map()
  vi.stubGlobal('localStorage', { getItem: key => storage.get(key), setItem: (key, id) => storage.set(key, id) })
})
afterEach(() => { cleanup(); vi.useRealTimers(); vi.resetAllMocks(); vi.restoreAllMocks(); vi.unstubAllGlobals() })

describe('coach voice selection', () => {
  it('defaults to pause and saves Mix locally without claiming the session or starting audio', async () => {
    const audioSession = { type: 'auto' }
    vi.stubGlobal('navigator', { audioSession })
    const { view } = runner()
    expect(view.result.current).toMatchObject({ solo: true, audioMode: 'session' })
    act(() => view.result.current.setSolo(false))
    expect(audioSession.type).toBe('auto')
    expect(createFieldVoice).not.toHaveBeenCalled()
    view.unmount()
    const next = runner()
    expect(next.view.result.current.solo).toBe(false)
    await next.toggle()
    expect(next.voice.speak.mock.lastCall[2]).toMatchObject({ solo: false, continuing: true })
    expect(next.view.result.current.status).toBe('on')
    next.end()
    tick(350)
    expect(next.voice.speak.mock.lastCall[2]).toMatchObject({ solo: false, continuing: true })
  })

  it('remembers a silent choice and applies it before enabling the next session', async () => {
    const { view } = runner()
    expect(view.result.current.voice).toBe('max')
    act(() => view.result.current.setVoice('danny'))
    act(() => view.result.current.setVoice('unknown'))
    expect(view.result.current.voice).toBe('danny')
    expect(view.result.current.status).toBe('off')
    view.unmount()
    const next = runner({ paused: true })
    expect(next.view.result.current.voice).toBe('danny')
    expect(createFieldVoice).not.toHaveBeenCalled()
    await next.toggle()
    expect(next.voice.setVoice).toHaveBeenCalledExactlyOnceWith('danny')
    expect(next.voice.setVoice).toHaveBeenCalledBefore(next.voice.enable)
    expect(next.voice.speak).not.toHaveBeenCalled()
    expect(next.voice.prime).not.toHaveBeenCalled()
  })

  it('cancels the old voice without previewing and ignores late playback and errors after resume', async () => {
    const { view, initial, voice, lines, toggle } = runner()
    const pending = Promise.withResolvers()
    voice.speak.mockReturnValueOnce(pending.promise)
    await toggle()
    const [, ended, { onPlay }] = voice.speak.mock.lastCall
    voice.cancel.mockClear()
    act(() => view.result.current.setVoice('serena'))
    expect(voice.cancel).toHaveBeenCalledOnce()
    expect(voice.setVoice).toHaveBeenLastCalledWith('serena')
    expect(view.result.current).toMatchObject({ voice: 'serena', stage: null, speaking: false })
    tick(30000)
    expect(lines()).toHaveLength(1)
    act(() => view.result.current.resume())
    expect(lines()[1]).toBe(lines()[0])
    await act(async () => {
      onPlay()
      ended()
      pending.reject(new Error('Old voice cancelled'))
    })
    tick(30000)
    expect(view.result.current).toMatchObject({ status: 'on', stage: 'listen', waiting: true, speaking: false })
    act(() => voice.speak.mock.lastCall[2].onPlay())
    expect(view.result.current).toMatchObject({ waiting: false, speaking: true })
    expect(lines()).toHaveLength(2)
    expect(initial.advance).not.toHaveBeenCalled()
    expect(initial.interrupt).not.toHaveBeenCalled()
  })
})

describe('spoken set control', () => {
  it('silently prepares the first drill without making the warm-up wait for it', async () => {
    const warmup = { cue: 'March for a minute.', durationSec: 60, elapsedSec: 0 }
    const { voice, view, lines, toggle, update, end, play, initial } = runner({ phase: 'warmup', warmup, seconds: 60 })
    const prefetch = Promise.withResolvers()
    voice.prime.mockResolvedValueOnce(true).mockReturnValueOnce(prefetch.promise)
    await toggle()
    update({ paused: true })
    expect(voice.prime.mock.calls[0][0]).toEqual(['Three.', 'Two.', 'One.', 'Go!'])
    const [next] = voice.prime.mock.calls[1][0]
    expect(next).toMatch(/Cone touches.*Left foot.*30 seconds/i)
    expect(lines()).toEqual([warmup.cue])
    expect(view.result.current).toMatchObject({ waiting: true, speaking: false })
    play()
    expect(view.result.current).toMatchObject({ waiting: false, speaking: true })
    end()
    await act(async () => {})
    tick(350)
    expect(lines().at(-1)).toBe('Three.')
    act(() => view.result.current.cancel())
    update({ phase: 'ready', warmup: null, handledWarmupCue: warmup.cue, seconds: null })
    expect(lines().at(-1)).toBe(next)
    await act(async () => { prefetch.resolve(false) })
    tick(5000)
    expect(lines()).toEqual([warmup.cue, 'Three.', next])
    expect(initial.advance).not.toHaveBeenCalled()
    expect(view.result.current.status).toBe('on')
  })

  it('drops late preparation when the player opens help', async () => {
    const { voice, view, toggle, update, initial } = runner()
    await toggle()
    const [, ended, { onPlay }] = voice.speak.mock.lastCall
    update({ blocked: true })
    act(() => { onPlay(); ended() })
    update({ blocked: false })
    tick(5000)
    expect(view.result.current).toMatchObject({ waiting: false, speaking: false, stage: null })
    expect(voice.speak).toHaveBeenCalledOnce()
    expect(initial.advance).not.toHaveBeenCalled()
  })

  it('generates the stop call in advance and holds the next beat when the audio clock lags', async () => {
    const drill = { id: 'cones', title: 'Left touches', instructions: 'Use small touches.', mode: 'time', restSec: 3 }
    const { voice, toggle, lines, end, play } = runner({ drill })
    let audioTime = 0
    voice.playbackMs = () => audioTime
    await toggle()
    expect(voice.prime).toHaveBeenCalledWith(['Three.', 'Two.', 'One.', 'Go!', 'Rest.'])
    expect(lines()).toHaveLength(1)
    end()
    audioTime += 350
    tick(350)
    play()
    end()
    audioTime += 865
    tick(1000)
    expect(lines().at(-1)).toBe('Three.')
    audioTime += 135
    tick(135)
    expect(lines().at(-1)).toBe('Two.')
  })

  it('waits for every count-in clip even when the briefing has already finished', async () => {
    const { view, voice, toggle, play, end, initial, lines } = runner()
    const clips = Promise.withResolvers()
    voice.prime.mockReturnValueOnce(clips.promise)
    await toggle()
    expect(voice.prime).toHaveBeenCalledExactlyOnceWith(['Three.', 'Two.', 'One.', 'Go!'])
    play()
    end()
    tick(30000)
    expect(lines()).toHaveLength(1)
    expect(view.result.current.stage).toBe('listen')
    await act(async () => { clips.resolve(true) })
    tick(349)
    expect(lines()).toHaveLength(1)
    tick(1)
    expect(lines().at(-1)).toBe('Three.')
    expect(view.result.current.stage).toBe('listen')
    play()
    expect(view.result.current.stage).toBe(3)
    expect(initial.advance).not.toHaveBeenCalled()
  })

  it.each([true, false])('ignores a paused count-in resolving to %s after resuming the same set', async ready => {
    const { view, voice, toggle, end, lines, initial } = runner()
    const old = Promise.withResolvers()
    const fresh = Promise.withResolvers()
    voice.prime.mockReturnValueOnce(old.promise).mockReturnValueOnce(fresh.promise)
    await toggle()
    end()
    act(() => view.result.current.cancel())
    act(() => view.result.current.resume())
    end()
    await act(async () => { old.resolve(ready) })
    tick(30000)
    expect(view.result.current).toMatchObject({ status: 'on', stage: 'listen' })
    expect(lines()).toHaveLength(2)
    await act(async () => { fresh.resolve(true) })
    tick(350)
    expect(lines().slice(2)).toEqual(['Three.'])
    expect(initial.advance).not.toHaveBeenCalled()
  })

  it('leaves the timer stopped if the required count-in fails to load', async () => {
    const { view, voice, toggle, end, initial, lines } = runner()
    voice.prime.mockResolvedValueOnce(false)
    await toggle()
    end()
    await act(async () => {})
    tick(30000)
    expect(view.result.current).toMatchObject({ status: 'error', stage: null })
    expect(initial.interrupt).toHaveBeenCalledOnce()
    expect(initial.advance).not.toHaveBeenCalled()
    expect(lines()).toHaveLength(1)
  })

  it('does not start the timer when Go arrives after the player paused on One', async () => {
    const { view, voice, toggle, play, end, initial } = runner()
    await toggle()
    end()
    tick(350)
    for (let beat = 3; beat > 0; beat--) {
      play()
      end()
      tick(1000)
    }
    expect(view.result.current.stage).toBe(1)
    const [line, ended, { onPlay }] = voice.speak.mock.lastCall
    expect(line).toBe('Go!')
    act(() => view.result.current.cancel())
    act(onPlay)
    act(ended)
    tick(30000)
    expect(initial.advance).not.toHaveBeenCalled()
    expect(view.result.current).toMatchObject({ status: 'on', stage: null, speaking: false })
  })

  it('waits for the whole briefing, counts in from audible beats, and advances only when Go plays', async () => {
    const { initial, voice, view, toggle, play, end, lines, update } = runner()
    expect(createFieldVoice).not.toHaveBeenCalled()
    await toggle()
    expect(initial.setHandsFreeSession).toHaveBeenCalledWith('practice-a', 'cones')
    expect(view.result.current.stage).toBe('listen')
    expect(lines()[0]).toMatch(/Cone touches.*Left foot.*30 seconds.*Keep the ball close/i)
    play()
    tick(30000)
    expect(lines()).toHaveLength(1)
    end()
    tick(350)
    for (const n of [3, 2, 1]) {
      tick(500) // simulate decoding on a slow phone
      play()
      expect(view.result.current.stage).toBe(n)
      end()
      tick(1000)
    }
    expect(lines().slice(1)).toEqual(['Three.', 'Two.', 'One.', 'Go!'])
    tick(2000)
    expect(initial.advance).not.toHaveBeenCalled()
    play()
    expect(view.result.current.stage).toBe('go')
    expect(initial.advance).toHaveBeenCalledExactlyOnceWith({ roundComplete: false })
    end()
    update({ phase: 'working', seconds: 30 })
    tick(900)
    expect(view.result.current.stage).toBeNull()
    expect(voice.speak).toHaveBeenCalledTimes(5)
    update({ phase: 'working', seconds: 16 })
    update({ phase: 'working', seconds: 15 })
    update({ phase: 'working', seconds: 15 })
    expect(lines().at(-1)).toMatch(/^Halfway!/)
    expect(voice.speak).toHaveBeenCalledTimes(6)
    await act(async () => {})
    update({ paused: true, row: { ...initial.row, status: 'stopped', actual: 15 } })
    act(() => view.result.current.resume())
    expect(lines().at(-1)).toBe('Left foot. Pick up where you left off.')
  })

  it('stops a running clock during download and waits for the pause before speaking', async () => {
    const { initial, toggle, lines, update } = runner({ phase: 'working', seconds: 30 })
    await toggle()
    expect(initial.interrupt).toHaveBeenCalledWith({ enabling: true })
    expect(lines()).toHaveLength(0)
    update({ phase: 'ready', seconds: null })
    expect(lines()[0]).toMatch(/Keep the ball close/)
    await toggle()
    expect(initial.setHandsFreeSession).toHaveBeenLastCalledWith(null)
  })

  it('respects a deliberate pause and rejects stale playback after Repeat, Pause or help', async () => {
    const { initial, voice, toggle, lines, view, end, update } = runner({
      paused: true, row: { id: 'cone', actual: 4, mode: 'time', target: 30, status: 'stopped' }
    })
    await toggle()
    expect(lines()).toHaveLength(0)
    act(() => view.result.current.resume())
    expect(lines()[0]).toContain('Keep the ball close.')
    const stale = voice.speak.mock.lastCall[1]
    act(() => view.result.current.replay())
    act(stale)
    tick(1000)
    expect(lines()).toHaveLength(2)
    end()
    tick(350)
    expect(lines().at(-1)).toBe('Three.')
    const delayedBeat = voice.speak.mock.lastCall[2].onPlay
    act(() => view.result.current.cancel())
    act(delayedBeat)
    tick(10000)
    expect(view.result.current.stage).toBeNull()
    act(() => view.result.current.resume())
    update({ blocked: true })
    end()
    update({ blocked: false })
    tick(30000)
    expect(initial.advance).not.toHaveBeenCalled()
    expect(lines()).toHaveLength(4)
  })

  it('interrupts and disarms on hide, including late replies', async () => {
    let visibility = 'visible'
    vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility)
    const { initial, voice, toggle, view, end } = runner()
    await toggle()
    visibility = 'hidden'
    act(() => document.dispatchEvent(new Event('visibilitychange')))
    expect(initial.interrupt).toHaveBeenCalledOnce()
    expect(initial.setHandsFreeSession).toHaveBeenLastCalledWith(null)
    expect(voice.dispose).toHaveBeenCalledOnce()
    visibility = 'visible'
    act(() => document.dispatchEvent(new Event('visibilitychange')))
    end()
    tick(30000)
    expect(initial.advance).not.toHaveBeenCalled()
    expect(view.result.current.status).toBe('off')
  })

  it('cannot arm from a cancelled download or a download for the previous drill', async () => {
    const { initial, voice, view, update } = runner()
    const fetch = Promise.withResolvers()
    voice.enable.mockReturnValue(fetch.promise)
    let loading
    act(() => { loading = view.result.current.toggle() })
    expect(view.result.current.status).toBe('loading')
    update({ drill: { id: 'next' } })
    await act(async () => { fetch.resolve(); await loading })
    expect(initial.setHandsFreeSession).not.toHaveBeenCalled()
    expect(voice.speak).not.toHaveBeenCalled()
    expect(voice.dispose).toHaveBeenCalledOnce()
  })

  it('opens reps automatically, waits for Done, and celebrates only a successful save', async () => {
    const { initial, voice, toggle, lines, update, end } = runner()
    await toggle()
    const next = { drill: { id: 'wall', title: 'Wall passes', instructions: 'Pass into the wall.' },
      row: { id: 'wall.1', mode: 'reps', target: 8 }, completedCount: 1 }
    update({ ...next, phase: 'rest', seconds: 10 })
    expect(initial.setHandsFreeSession).toHaveBeenLastCalledWith('practice-a', 'wall')
    expect(lines().at(-1)).toBe('Rest for 10 seconds.')
    update(next)
    expect(initial.advance).toHaveBeenCalledOnce()
    update({ ...next, phase: 'working' })
    expect(lines().at(-1)).toMatch(/8 reps.*Pass into the wall.*Tap Done/)
    end()
    tick(120000)
    expect(initial.advance).toHaveBeenCalledOnce()
    update({ ...next, phase: 'complete', completedCount: 2 })
    expect(initial.advance).toHaveBeenCalledTimes(2)
    expect(lines().at(-1)).not.toMatch(/Full time/)
    update({ ...next, phase: 'complete', completedCount: 2, saved: true, available: false })
    expect(voice.speak.mock.lastCall[2].sound).toBe('finish')
    end()
    expect(voice.dispose).toHaveBeenCalledOnce()
  })
})
