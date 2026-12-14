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
    prime: vi.fn(), cancel: vi.fn(), dispose: vi.fn()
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
beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { cleanup(); vi.useRealTimers(); vi.resetAllMocks(); vi.restoreAllMocks() })

describe('spoken set control', () => {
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
