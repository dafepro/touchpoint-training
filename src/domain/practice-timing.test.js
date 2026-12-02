import { describe, it, expect } from 'vitest'
import { coachTotalMinutes, prescribedCooldown, prescribedWarmup, remainingSetup } from './practice-timing.js'

const practice = (note, instructions, first = {}) => ({ note, drills: [{ title: 'Touches', mode: 'reps', instructions, ...first }] })

describe('timing in existing practice passes', () => {
  it('finds the whole-practice estimate and leaves per-exercise durations alone', () => {
    expect(coachTotalMinutes('Warm up for 4 minutes. Allow about 20–25 minutes including rests and an easy 2-minute finish.')).toBe('20–25')
    expect(coachTotalMinutes('Total session time: 15 min.')).toBe('15')
    expect(coachTotalMinutes('Allow 5 minutes for rest. Work for 2 minutes.')).toBeNull()
    expect(coachTotalMinutes('Allow about 25–20 minutes.')).toBeNull()
  })
  it('selects the detailed setup and preserves every other instruction after warm-up', () => {
    const setup = 'Use a mat. Before the session, warm up for 4 minutes with easy marching. Stop if it hurts.'
    const warmup = prescribedWarmup(practice('Warm up for 4 minutes, then start the drills.', 'Setup: ' + setup))
    expect(warmup).toEqual({ cue: 'Warm up for 4 minutes with easy marching.', durationSec: 240 })
    expect(remainingSetup(setup, warmup.cue)).toBe('Use a mat. Stop if it hurts.')
  })
  it('prefers the practice-level time if instructions disagree and supports untimed movement', () => {
    expect(prescribedWarmup(practice('Warm up for 4 minutes.', 'Warm up for 2 minutes.')).durationSec).toBe(240)
    expect(prescribedWarmup(practice('Start with a warm-up.', ''))?.durationSec).toBeNull()
    expect(prescribedWarmup(practice('Warm up for 3 minutes.', 'Setup: Warm up with easy ball touches.'))).toEqual({
      cue: 'Warm up with easy ball touches.', durationSec: 180
    })
    expect(remainingSetup('Warm up for 3 minutes, then start with the ball on the line.', 'Warm up for 3 minutes')).toBe('Start with the ball on the line.')
  })
  it('counts explicit minutes and seconds and leaves ranges and per-side prescriptions open', () => {
    const warmup = (note) => prescribedWarmup(practice(note, ''))
    expect(warmup('Warm-up with marching for 1 minute and 30 seconds.').durationSec).toBe(90)
    expect(warmup('Start with a 4-minute warm-up.').durationSec).toBe(240)
    expect(warmup('Warm up for 3–4 minutes.').durationSec).toBeNull()
    expect(warmup('Warm up for 30 seconds per leg.').durationSec).toBeNull()
  })
  it('keeps watch-only, optional, already listed and incidental warm-ups out of the prelude', () => {
    expect(prescribedWarmup(practice('Warm up for 4 minutes.', '', { mode: 'watch' }))).toBeNull()
    expect(prescribedWarmup(practice('Warm up for 4 minutes.', '', { title: 'Easy warm-up' }))).toBeNull()
    expect(prescribedWarmup(practice('Warm up if needed.', 'Setup: Use a ball.\nWarm up again between sets.'))).toBeNull()
  })
})

describe('the prescribed finish', () => {
  const overview = 'Allow about 20–25 minutes including rests and an easy 2-minute finish.'
  it('pairs the coach’s finish with the final movement in an existing pass', () => {
    const instruction = 'Focus: Steady position without breath-holding. After the final set, walk easily for 2 minutes.'
    expect(prescribedCooldown(practice(overview, instruction))).toEqual({ cue: 'Walk easily for 2 minutes.', durationSec: 120 })
    expect(prescribedCooldown(practice(overview, ''))?.durationSec).toBe(120)
    expect(prescribedCooldown(practice('Finish with a gentle walk.', ''))).toEqual({ cue: 'Finish with a gentle walk.', durationSec: null })
    expect(prescribedCooldown(practice('Cool down for 2–4 minutes.', ''))?.durationSec).toBeNull()
  })
  it('keeps recovery between sets, skills, optional notes and dedicated cooldown drills out of the finish', () => {
    for (const note of ['Walk after each rep.', 'Finish with a shot.', 'Cool down if needed.', 'Cool down between sets.', 'Cooldown is optional.'])
      expect(prescribedCooldown(practice(note, ''))).toBeNull()
    expect(prescribedCooldown(practice(overview, '', { mode: 'watch' }))).toBeNull()
    expect(prescribedCooldown(practice(overview, '', { title: 'Easy walk and reset' }))).toBeNull()
  })
})
