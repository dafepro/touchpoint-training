import { describe, expect, it } from 'vitest'
import { coachCue } from './coach-script.js'
import { standardDrills } from './standard-workouts.js'

function work(drill, side = null) {
  return {
    phase: 'working', drill, seconds: drill.durationSec ?? null,
    row: { id: 'first', setNumber: 1, side, mode: drill.mode, target: drill.durationSec ?? drill.reps }
  }
}

const taps = work({
  title: 'Toe taps', mode: 'time', durationSec: 40,
  instructions: 'Setup: Put the ball in front of you.\nAlternate light toe taps on the ball, switching feet each touch.'
})

describe('audio coach', () => {
  it('coaches the movement, leaves space to play and calls out one challenge and the last three ticks', () => {
    const calls = []
    let previous = null
    for (let seconds = 40; seconds >= 0; seconds--) {
      const current = { ...taps, seconds }
      const cue = coachCue(previous, current)
      if (cue) calls.push([seconds, cue.text])
      expect(coachCue(current, current)).toBeNull()
      previous = current
    }
    expect(calls).toEqual([
      [40, expect.stringMatching(/Toe taps.*40 seconds.*switching feet/)],
      [20, expect.stringMatching(/Halfway.*quiet taps/i)],
      [3, 'Three.'], [2, 'Two.'], [1, 'One.']
    ])
    expect(coachCue({ ...taps, seconds: 5 }, { ...taps, seconds: 2 })).toBeNull()
  })

  it('retains the action before a prescribed hold and gives a rep logging prompt without inventing progress', () => {
    const state = work({
      title: 'Glute bridges', mode: 'reps', reps: 15,
      instructions: 'Setup: Use a mat.\nLie on your back. Lift your hips. Hold for 2 seconds, then lower slowly. Demonstration: Test.'
    })
    const cue = coachCue(null, state)
    expect(cue.text).toMatch(/15 reps.*Lift your hips.*2 seconds.*lower slowly.*tap Log/)
    expect(cue.text).not.toMatch(/Demonstration|logged|complete/)
    expect(coachCue(state, state, { replay: true }).text).toMatch(/Use a mat.*Lift your hips.*2 seconds/)
    expect(coachCue(state, { ...state, row: { ...state.row, actual: 8 } })).toBeNull()
  })

  it('keeps playful cues tied to the actual prescription and only calls out logged milestones', () => {
    const bridge = work({
      title: 'Glute bridges', mode: 'reps', reps: 15,
      instructions: 'Press through your feet and raise your hips by squeezing your glutes. Pause for 2 seconds, then lower slowly.'
    })
    expect(coachCue(null, bridge).text).toContain('Freeze like a statue for 2 seconds')
    const changed = { ...bridge, drill: { ...bridge.drill, instructions: bridge.drill.instructions.replace('2 seconds', '4 seconds') } }
    expect(coachCue(null, changed).text).toMatch(/Pause for 4 seconds/)
    const rest = { ...bridge, phase: 'rest', seconds: 30, completedCount: 1, totalCount: 4, row: { ...bridge.row, setNumber: 2 } }
    expect(coachCue({ ...bridge, completedCount: 0 }, rest).text).toContain('First set logged!')
    expect(coachCue(null, rest).text).not.toContain('logged')
  })

  it('says the active foot or leg and preserves the prescribed movement across the starter library', () => {
    for (const drill of standardDrills()) {
      const state = work(drill, drill.side === 'each' ? 'right' : null)
      const text = coachCue(null, state).text
      expect(text, drill.title).not.toMatch(/shown|check the drill guide|\bundefined\b|https?:|\b\d+ m\b/i)
      if (drill.side === 'each') expect(text).toMatch(/right (leg|foot)/i)
      if (drill.title === 'Small clock touches') expect(text).toMatch(/right leg.*forward, sideways, then back/i)
      if (drill.title === 'Choose a touch sequence') expect(text).toMatch(/four inside touches.*one gentle sole roll.*short dribble/)
      const replay = coachCue(state, state, { replay: true }).text
      expect(replay.split(/\s+/).length).toBeLessThanOrEqual(60)
    }
  })

  it('previews a short drill before its timer and keeps auto-start directions distinct from manual starts', () => {
    const next = work({
      title: 'Ball rolls', instructions: 'Setup: Set out a ball.\nRoll the ball back.', mode: 'time', durationSec: 3
    }, 'left')
    const ready = { ...next, phase: 'ready', autoStart: true, seconds: 15 }
    expect(coachCue(taps, ready).text).toMatch(/Ball rolls.*Left foot.*15 seconds.*Set out a ball.*Roll the ball back/)
    expect(coachCue(taps, ready).text).not.toMatch(/tap start/i)
    expect(coachCue(ready, next).shortText).toBe('Left foot.')
    expect(coachCue(taps, { ...ready, autoStart: false }).text).toMatch(/tap start/i)
  })

  it('calls the next foot across rest, keeps pauses quiet and allows an explicit replay while paused', () => {
    const state = { ...taps, phase: 'rest', seconds: 20, row: { ...taps.row, id: 'second', side: 'right' } }
    expect(coachCue(taps, state)).toMatchObject({ sound: 'rest', text: expect.stringMatching(/20 seconds.*right foot/i) })
    const paused = { ...state, phase: 'ready', seconds: null, paused: true }
    expect(coachCue(state, paused)).toBeNull()
    expect(coachCue(paused, paused, { replay: true }).text).toMatch(/Right foot.*toe taps.*Tap Resume/)
    expect(coachCue(paused, { ...paused, blocked: true }, { replay: true })).toBeNull()
  })

  it('offers a single heads up on longer rests and a halfway cue in long warmups and cooldowns', () => {
    const rest = { ...taps, phase: 'rest', seconds: 10, totalSeconds: 30, row: { ...taps.row, side: 'left' } }
    const before = { ...rest, seconds: 11 }
    expect(coachCue(before, rest)).toMatchObject({ optional: true, text: expect.stringMatching(/Ten seconds.*left foot/i) })
    expect(coachCue(rest, rest)).toBeNull()
    expect(coachCue(before, { ...rest, totalSeconds: 15 })).toBeNull()
    for (const phase of ['warmup', 'cooldown']) {
      const interval = { phase, seconds: 30, [phase]: { durationSec: 60, begun: true } }
      expect(coachCue({ ...interval, seconds: 31 }, interval)?.optional).toBe(true)
      expect(coachCue(interval, interval)).toBeNull()
    }
  })

  it('guides warmup, cooldown, saving and the saved result without awarding unobserved work', () => {
    const warmup = { ...taps, phase: 'warmup', warmup: { cue: 'Warm up with easy marching.' } }
    expect(coachCue(null, warmup).text).toContain('easy marching')
    expect(coachCue({ ...warmup, seconds: 2 }, { ...warmup, seconds: 0 }).text).toMatch(/Toe taps.*Tap Start/)
    const cooldown = { phase: 'cooldown', cooldown: { cue: 'Walk easily.', begun: false } }
    expect(coachCue(taps, cooldown).text).toMatch(/Tap Start cooldown/)
    const running = { ...cooldown, seconds: 30, cooldown: { ...cooldown.cooldown, begun: true } }
    expect(coachCue(cooldown, running).text).toMatch(/Walk easily/)
    expect(coachCue({ ...running, seconds: 1 }, { ...running, seconds: 0 }).text).toMatch(/Tap Save/)
    expect(coachCue(taps, { phase: 'complete' }).text).toMatch(/Tap Finish/)
    expect(coachCue(taps, { phase: 'complete', saved: true }).text).not.toMatch(/Tap/)
  })

  it('keeps self-paced play untimed and skips links, identifiers and overlong text', () => {
    const state = work({
      title: 'Drill 123456789012', mode: 'practice',
      instructions: 'Visit https://example.com for steps. ' + 'word '.repeat(500)
    })
    const cue = coachCue(null, { ...state, finalRow: true })
    expect(cue.text).not.toMatch(/12345|https|word|seconds|reps/)
    expect(cue.text).toMatch(/drill guide.*Tap Finish/)
    expect(coachCue(state, { ...state, practiceSeconds: 60 })).toBeNull()
  })
})
