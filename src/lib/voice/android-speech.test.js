import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { playAndroidSpeech } from './android-speech.js'
import { shortAudioClips } from './short-audio.js'

vi.mock('./short-audio.js', () => ({ shortAudioClips: vi.fn() }))

let players, revoke
beforeEach(() => {
  vi.useFakeTimers()
  players = []
  vi.stubGlobal('Audio', class {
    constructor() { players.push(this) }
    play = vi.fn().mockResolvedValue(undefined)
    pause = vi.fn()
    load = vi.fn()
    removeAttribute = vi.fn()
    duration = 2
    currentTime = 0
    ended = false
    finish() {
      this.ended = true
      this.onpause()
      this.onended()
    }
  })
  vi.spyOn(URL, 'createObjectURL').mockImplementation(() => 'blob:test-' + players.length)
  revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

function cue(count = 1) {
  shortAudioClips.mockReturnValue(Array.from({ length: count }, () => new Blob()))
  const callbacks = {
    started: vi.fn(), ended: vi.fn(), unavailable: vi.fn(), interrupted: vi.fn(),
    canStart: vi.fn(() => true)
  }
  const stop = playAndroidSpeech({}, callbacks)
  return { ...callbacks, stop }
}

function expectReleased() {
  expect(vi.getTimerCount()).toBe(0)
  expect(revoke.mock.calls.flat()).toEqual(players.map(player => player.src))
  for (const player of players) {
    expect(player.pause).toHaveBeenCalledOnce()
    expect(player.removeAttribute).toHaveBeenCalledExactlyOnceWith('src')
    expect(player.load).toHaveBeenCalledOnce()
    for (const name of ['onloadedmetadata', 'onplaying', 'onpause', 'onerror', 'onended'])
      expect(player[name]).toBeNull()
  }
}

it('plays in order despite out-of-order metadata and signals one start and finish', () => {
  const { started, ended, unavailable, interrupted, stop } = cue(3)
  const [first, second, last] = players
  last.onloadedmetadata()
  expect(last.play).not.toHaveBeenCalled()
  first.onloadedmetadata()
  expect(first.play).toHaveBeenCalledOnce()
  expect(started).not.toHaveBeenCalled()
  first.onplaying()
  first.currentTime = 0.65
  expect(started.mock.calls[0][0]()).toBe(0.65)
  first.finish()
  expect(second.play).not.toHaveBeenCalled()
  second.onloadedmetadata()
  expect(second.play).toHaveBeenCalledOnce()
  second.onplaying()
  second.finish()
  expect(last.play).toHaveBeenCalledOnce()
  last.onplaying()
  expect(ended).not.toHaveBeenCalled()
  last.finish()
  stop()
  expect(started).toHaveBeenCalledOnce()
  expect(ended).toHaveBeenCalledOnce()
  expect(unavailable).not.toHaveBeenCalled()
  expect(interrupted).not.toHaveBeenCalled()
  expectReleased()
})

it.each([NaN, Infinity, 0, 5, 5.1])('rejects duration %s before playing and permits fallback', duration => {
  const { unavailable, interrupted } = cue(2)
  players[0].duration = duration
  players[0].onloadedmetadata()
  expect(players[0].play).not.toHaveBeenCalled()
  expect(unavailable).toHaveBeenCalledOnce()
  expect(interrupted).not.toHaveBeenCalled()
  expectReleased()
})

it('drops an expired cue when metadata arrives and never asks for fallback', () => {
  const { started, ended, canStart, unavailable } = cue()
  canStart.mockReturnValue(false)
  players[0].onloadedmetadata()
  expect(players[0].play).not.toHaveBeenCalled()
  expect(started).not.toHaveBeenCalled()
  expect(ended).toHaveBeenCalledOnce()
  expect(unavailable).not.toHaveBeenCalled()
  expectReleased()
})

it.each(['metadata', 'play'])('cancels pending %s without late callbacks or a retry', async phase => {
  const { started, ended, unavailable, interrupted, stop } = cue(2)
  const pending = Promise.withResolvers()
  const first = players[0]
  first.play.mockReturnValue(pending.promise)
  const lateMetadata = first.onloadedmetadata
  if (phase === 'play') lateMetadata()
  const lateStart = first.onplaying
  stop()
  stop()
  lateMetadata()
  lateStart?.()
  if (phase === 'play') pending.reject(new DOMException('Stopped', 'AbortError'))
  await vi.runAllTimersAsync()
  expect(first.play).toHaveBeenCalledTimes(phase === 'play' ? 1 : 0)
  for (const callback of [started, ended, unavailable, interrupted]) expect(callback).not.toHaveBeenCalled()
  expectReleased()
})

it.each(['pause', 'error', 'timeout'])('interrupts on %s once speech begins without replaying any part', reason => {
  const { interrupted, unavailable, ended } = cue(2)
  const [first, next] = players
  first.onloadedmetadata()
  first.onplaying()
  next.onloadedmetadata()
  if (reason === 'timeout') vi.runAllTimers()
  else first['on' + reason]()
  expect(interrupted).toHaveBeenCalledOnce()
  expect(unavailable).not.toHaveBeenCalled()
  expect(ended).not.toHaveBeenCalled()
  expect(next.play).not.toHaveBeenCalled()
  expectReleased()
})

it.each(['NotAllowedError', 'AbortError'])('handles %s before the first word', async name => {
  const { unavailable, interrupted, started } = cue()
  players[0].play.mockRejectedValue(new DOMException('Playback denied', name))
  players[0].onloadedmetadata()
  await Promise.resolve()
  expect(started).not.toHaveBeenCalled()
  expect(unavailable).toHaveBeenCalledTimes(name === 'NotAllowedError' ? 1 : 0)
  expect(interrupted).toHaveBeenCalledTimes(name === 'AbortError' ? 1 : 0)
  expectReleased()
})

it('allows fallback once if metadata never arrives', () => {
  const { unavailable } = cue()
  vi.runAllTimers()
  expect(unavailable).toHaveBeenCalledOnce()
  expect(players[0].play).not.toHaveBeenCalled()
  expectReleased()
})
