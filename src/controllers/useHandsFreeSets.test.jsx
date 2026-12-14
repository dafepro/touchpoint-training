// @vitest-environment happy-dom
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createFieldVoice } from '../lib/field-voice.js'
import useHandsFreeSets from './useHandsFreeSets.js'

vi.mock('../lib/field-voice.js', () => ({ createFieldVoice: vi.fn() }))

const options = () => ({
  sessionId: 'practice-a', available: true, paused: false, blocked: false,
  setHandsFreeSession: vi.fn(), interrupt: vi.fn(),
  phase: 'working', seconds: 30,
  row: { id: 'cones.1.left', setNumber: 1, mode: 'time', side: 'left' },
  drill: { id: 'cones', title: 'Cone touches', instructions: 'Keep the ball close.' }
})
function player() {
  return { enable: vi.fn().mockResolvedValue(), speak: vi.fn().mockResolvedValue(),
    prime: vi.fn(), cancel: vi.fn(), dispose: vi.fn() }
}
afterEach(() => { cleanup(); vi.resetAllMocks(); vi.restoreAllMocks() })
describe('spoken set control', () => {
  it('loads only on tap, arms when ready, and dispatches one fresh cue per observed second', async () => {
    const voice = player()
    createFieldVoice.mockReturnValue(voice)
    const initial = options()
    const view = renderHook(useHandsFreeSets, { initialProps: initial })
    expect(createFieldVoice).not.toHaveBeenCalled()
    await act(() => view.result.current.toggle())
    expect(initial.setHandsFreeSession).toHaveBeenCalledWith('practice-a', 'cones')
    expect(voice.speak.mock.calls[0][0]).toMatch(/Cone touches.*Left foot.*30 seconds.*Keep the ball close/i)
    view.rerender({ ...initial, seconds: 4 })
    view.rerender({ ...initial, seconds: 3 })
    view.rerender({ ...initial, seconds: 3 })
    view.rerender({ ...initial, seconds: 1 })
    expect(voice.speak.mock.calls.map(([cue]) => cue)).toEqual([expect.stringContaining('Left foot. 30 seconds.'), 'Three.'])
    await act(() => view.result.current.toggle())
    expect(initial.setHandsFreeSession).toHaveBeenLastCalledWith(null)
    expect(initial.interrupt).not.toHaveBeenCalled()
    expect(voice.dispose).toHaveBeenCalledOnce()
  })
  it('interrupts and disarms on hide, including late audio replies', async () => {
    let visibility = 'visible'
    vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility)
    const voice = player()
    createFieldVoice.mockReturnValue(voice)
    const initial = options()
    const view = renderHook(useHandsFreeSets, { initialProps: initial })
    await act(() => view.result.current.toggle())
    visibility = 'hidden'
    act(() => document.dispatchEvent(new Event('visibilitychange')))
    expect(initial.interrupt).toHaveBeenCalledOnce()
    expect(initial.setHandsFreeSession).toHaveBeenLastCalledWith(null)
    expect(voice.dispose).toHaveBeenCalledOnce()
    visibility = 'visible'
    act(() => document.dispatchEvent(new Event('visibilitychange')))
    expect(view.result.current.status).toBe('off')
  })
  it('cannot arm from a cancelled download or a download for the previous drill', async () => {
    let done
    const voice = player()
    voice.enable.mockReturnValue(new Promise(resolve => { done = resolve }))
    createFieldVoice.mockReturnValue(voice)
    const initial = options()
    const view = renderHook(useHandsFreeSets, { initialProps: initial })
    let loading
    act(() => { loading = view.result.current.toggle() })
    expect(view.result.current.status).toBe('loading')
    view.rerender({ ...initial, drill: { id: 'next' } })
    await act(async () => { done(); await loading })
    expect(initial.setHandsFreeSession).not.toHaveBeenCalled()
    expect(initial.interrupt).not.toHaveBeenCalled()
    expect(voice.speak).not.toHaveBeenCalled()
    expect(voice.dispose).toHaveBeenCalledOnce()
  })
  it('continues coaching a different drill while leaving the player in control of reps', async () => {
    const voice = player()
    createFieldVoice.mockReturnValue(voice)
    const initial = options()
    const view = renderHook(useHandsFreeSets, { initialProps: initial })
    await act(() => view.result.current.toggle())
    const next = { ...initial, drill: { id: 'wall', title: 'Wall passes', instructions: 'Pass into the wall.' },
      row: { id: 'wall.1', mode: 'reps', target: 8 }, seconds: null }
    view.rerender({ ...next, phase: 'rest', seconds: 10 })
    expect(view.result.current.status).toBe('on')
    expect(initial.setHandsFreeSession).toHaveBeenLastCalledWith('practice-a', 'wall')
    expect(voice.speak.mock.lastCall[0]).toMatch(/Rest.*Wall passes/)
    view.rerender({ ...next, phase: 'ready' })
    expect(voice.speak.mock.lastCall[0]).toMatch(/Tap start/i)
    view.rerender(next)
    expect(voice.speak.mock.lastCall[0]).toMatch(/8 reps.*Pass into the wall.*Log/)
    expect(voice.dispose).not.toHaveBeenCalled()
    view.rerender({ ...next, phase: 'complete', saved: true, completedCount: 2, totalCount: 2, available: false })
    const [text, end, settings] = voice.speak.mock.lastCall
    expect(text).not.toMatch(/tap finish/i)
    expect(settings.sound).toBe('finish')
    act(end)
    expect(voice.dispose).toHaveBeenCalledOnce()
  })

  it('lets the player stop a new drill countdown without recording work', async () => {
    vi.useFakeTimers()
    try {
      const voice = player()
      createFieldVoice.mockReturnValue(voice)
      const initial = { ...options(), seconds: 1, completedCount: 0, startNext: vi.fn() }
      const view = renderHook(useHandsFreeSets, { initialProps: initial })
      await act(() => view.result.current.toggle())
      act(() => view.result.current.setAutoAdvance(true))
      view.rerender({ ...initial, phase: 'ready', completedCount: 1, seconds: null,
        drill: { id: 'rolls', title: 'Ball rolls', durationSec: 30 },
        row: { id: 'rolls.1', status: 'pending', mode: 'time' } })
      expect(view.result.current.leadIn).toBe(15)
      act(() => vi.advanceTimersByTime(1000))
      expect(view.result.current.leadIn).toBe(14)
      act(() => view.result.current.cancel())
      act(() => vi.advanceTimersByTime(30000))
      expect(initial.startNext).not.toHaveBeenCalled()
      expect(view.result.current.leadIn).toBeNull()
      expect(voice.speak.mock.lastCall[0]).toMatch(/tap start/i)
    } finally { vi.useRealTimers() }
  })

  it('stops speech immediately in help and never catches up the missed countdown on close', async () => {
    const voice = player()
    createFieldVoice.mockReturnValue(voice)
    const initial = options()
    const view = renderHook(useHandsFreeSets, { initialProps: initial })
    await act(() => view.result.current.toggle())
    view.rerender({ ...initial, blocked: true, seconds: 3 })
    expect(voice.cancel).toHaveBeenCalled()
    view.rerender({ ...initial, blocked: false, paused: true, phase: 'ready', seconds: 0 })
    expect(voice.speak.mock.calls.map(([cue]) => cue)).toEqual([expect.stringContaining('Left foot. 30 seconds.')])
  })
})
