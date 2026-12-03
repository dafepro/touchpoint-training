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
  drill: { id: 'cones', title: 'Cone touches' }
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
    expect(voice.speak).toHaveBeenCalledWith('Left foot. 30 seconds.')
    view.rerender({ ...initial, seconds: 4 })
    view.rerender({ ...initial, seconds: 3 })
    view.rerender({ ...initial, seconds: 3 })
    view.rerender({ ...initial, seconds: 1 })
    expect(voice.speak.mock.calls.map(([cue]) => cue)).toEqual(['Left foot. 30 seconds.', 'Three.'])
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
  it('disarms at a new drill, speaks the handoff, then releases the voice', async () => {
    const voice = player()
    createFieldVoice.mockReturnValue(voice)
    const initial = options()
    const view = renderHook(useHandsFreeSets, { initialProps: initial })
    await act(() => view.result.current.toggle())
    view.rerender({ ...initial, phase: 'rest', drill: { id: 'wall', title: 'Wall passes' },
      row: { id: 'wall.1', mode: 'reps' }, seconds: 10 })
    expect(view.result.current.status).toBe('off')
    expect(initial.setHandsFreeSession).toHaveBeenLastCalledWith(null)
    const [cue, finishHandoff] = voice.speak.mock.lastCall
    expect(cue).toBe('Rest. Next, Wall passes. Tap start when ready.')
    expect(voice.dispose).not.toHaveBeenCalled()
    act(finishHandoff)
    expect(voice.dispose).toHaveBeenCalledOnce()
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
    expect(voice.speak.mock.calls.map(([cue]) => cue)).toEqual(['Left foot. 30 seconds.'])
  })
})
