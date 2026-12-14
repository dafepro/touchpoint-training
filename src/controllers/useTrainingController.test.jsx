// @vitest-environment happy-dom
import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import { IDBFactory } from 'fake-indexeddb'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { syntheticCatalog } from '../../fixtures/catalog.js'
import { createTrainingRepository } from '../storage/index.js'
import useTrainingController from './useTrainingController.js'

let elapsed, databaseName, result
const plan = syntheticCatalog.assignments[0]
const timed = { ...plan.drills[1], durationSec: 2 }
const send = (type, fields) => {
  const { active, command } = result.current
  return command(type, { expectedPhase: active.phase, ...fields }, { sessionId: active.id, rowId: active.currentRowId })
}
const arm = () => result.current.setHandsFreeSession(result.current.active.id, timed.id)
const advance = () => send('ADVANCE_HANDS_FREE')

beforeEach(async () => {
  elapsed = 0
  vi.spyOn(Date, 'now').mockImplementation(() => 1800000000000 + elapsed)
  vi.spyOn(performance, 'now').mockImplementation(() => elapsed)
  vi.stubGlobal('indexedDB', new IDBFactory())
  vi.stubGlobal('matchMedia', () => ({ matches: true }))
  Object.defineProperty(navigator, 'locks', {
    configurable: true, value: { request: (_name, _opts, callback) => callback({}) }
  })
  databaseName = crypto.randomUUID()
  result = renderHook(() => useTrainingController({ databaseName })).result
  await waitFor(() => expect(result.current.ready).toBe(true))
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  delete navigator.locks
})

it.each([
  ['timed drill', undefined, 'ready'],
  ['warm-up', 'Warm up for 4 minutes.', 'warmup']
])('leaves a guided %s stopped from launch until Go, even during a slow voice download', async (_, note, phase) => {
  await act(() => result.current.start({ ...plan, note, drills: [timed] }, 'featured', undefined, true))
  elapsed = 18000
  expect(result.current.active).toMatchObject({ phase, timer: null, rows: [{ status: 'pending', actual: null }] })
  if (note) expect(result.current.active.warmup).toMatchObject({ elapsedSec: 0, startedAt: null })
  const store = createTrainingRepository({ name: databaseName })
  const { activeSession } = await store.load()
  expect(activeSession).toEqual(result.current.active)
  expect(activeSession).not.toHaveProperty('audioLaunch')
  await store.close()
  act(arm)
  await act(advance)
  if (note) expect(result.current.view.warmup).toMatchObject({ elapsedSec: 0, startedAt: 1800000018000 })
  else expect(result.current.view).toMatchObject({ phase: 'working', remainingSec: 2 })
})

it('lets only the mounted, visible coach start work and save the final observed row once', async () => {
  await act(() => result.current.start({ ...plan, drills: [timed] }, 'single-drill'))
  elapsed = 900
  await act(() => send('INTERRUPT_HANDS_FREE', { enabling: true }))
  await act(async () => {
    expect(await advance()).toBeNull()
    arm()
    const pending = advance()
    result.current.setHandsFreeSession(null)
    expect(await pending).toBeNull()
    arm()
    const dialog = document.createElement('dialog')
    dialog.setAttribute('open', '')
    document.body.append(dialog)
    expect(await advance()).toBeNull()
    dialog.remove()
  })
  expect(result.current.view.phase).toBe('ready')
  elapsed = 12500
  await act(advance)
  expect(result.current.view.remainingSec).toBe(2)
  elapsed += 2000
  await act(() => send('TICK'))
  expect(result.current.view.phase).toBe('complete')
  const visible = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
  await act(async () => expect(await advance()).toBeNull())
  visible.mockReturnValue('visible')
  await act(async () => {
    const [accepted, duplicate] = await Promise.all([advance(), advance()])
    expect(accepted.sessions).toHaveLength(1)
    expect(duplicate).toBeNull()
  })
  const store = createTrainingRepository({ name: databaseName })
  expect(await store.load()).toMatchObject({
    activeSession: null, sessions: [{ status: 'completed', rows: [{ status: 'done', actual: 2 }] }]
  })
  await store.close()
})

it('rejects a late coach callback after a gap and resumes only the observed part of an open round', async () => {
  const free = { ...plan.drills[3], id: timed.id, mode: 'practice' }
  await act(() => result.current.start({ ...plan, drills: [free] }, 'single-drill'))
  act(arm)
  elapsed = 1600
  await act(() => send('TICK'))
  elapsed = 62000
  await act(async () => {
    expect(await send('ADVANCE_HANDS_FREE', { roundComplete: true })).toBeNull()
    await send('TICK')
  })
  expect(result.current.view).toMatchObject({ practiceSeconds: 1.6, practicePaused: true })
  await act(advance)
  expect(result.current.view.practicePaused).toBe(false)
  expect(result.current.view.practiceSeconds).toBe(1.6)
  elapsed += 1000
  await act(() => send('TICK'))
  elapsed += 40000
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
  await act(async () => {
    const pending = send('INTERRUPT_HANDS_FREE')
    result.current.setHandsFreeSession(null)
    await pending
  })
  expect(result.current.view).toMatchObject({ practicePaused: true, practiceSeconds: 2.6 })
})
