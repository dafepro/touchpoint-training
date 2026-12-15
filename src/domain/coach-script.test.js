import { describe, expect, it } from 'vitest'
import { coachCue, coachIntro, countIn, finishCue, upcomingCoachLines } from './coach-script.js'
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
  it('reserves the three-count for starting and leaves room to play during a set', () => {
    const intro = coachIntro(taps)
    expect(intro.text).toMatch(/Toe taps.*40 seconds.*switching feet/)
    expect(intro.text).not.toMatch(/\bgo\b|start/i)
    expect(intro.sound).toBeUndefined()
    expect(countIn).toEqual(['Three.', 'Two.', 'One.', 'Go!'])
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
      [20, expect.stringMatching(/Halfway.*quiet taps/i)],
      [5, 'Five seconds left!']
    ])
    expect(coachCue({ ...taps, seconds: 5 }, { ...taps, seconds: 2 })).toBeNull()
  })

  it('retains the action before a prescribed hold and gives a rep logging prompt without inventing progress', () => {
    const state = work({
      title: 'Glute bridges', mode: 'reps', reps: 15,
      instructions: 'Setup: Use a mat.\nLie on your back. Lift your hips. Hold for 2 seconds, then lower slowly. Demonstration: Test.'
    })
    const cue = coachCue(null, state)
    expect(cue.text).toMatch(/15 reps.*Lift your hips.*2 seconds.*lower slowly.*Tap Done/)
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
    expect(coachCue({ ...bridge, completedCount: 0 }, rest).text).toContain('First set done!')
    expect(coachCue(null, rest).text).not.toContain('done!')
  })

  it('says the active foot or leg and preserves the prescribed movement across the starter library', () => {
    for (const drill of standardDrills()) {
      const state = work(drill, drill.side === 'each' ? 'right' : null)
      const text = coachIntro(state).text
      expect(text, drill.title).not.toMatch(/shown|check the drill guide|\bundefined\b|https?:|\b\d+ m\b/i)
      if (drill.side === 'each') expect(text).toMatch(/right (leg|foot)/i)
      if (drill.title === 'Small clock touches') expect(text).toMatch(/right leg.*forward, sideways, then back/i)
      if (drill.title === 'Choose a touch sequence') expect(text).toMatch(/four inside touches.*one gentle sole roll.*short dribble/)
      const replay = coachCue(state, state, { replay: true }).text
      expect(replay.split(/\s+/).length).toBeLessThanOrEqual(60)
    }
  })

  it('predicts only upcoming calls, even when resuming partway through a timed set', () => {
    const last = { ...taps, completedCount: 2, totalCount: 3 }
    expect(upcomingCoachLines(last)).toEqual([
      expect.stringMatching(/Halfway.*quiet taps/i), 'Five seconds left!', finishCue
    ])
    expect(upcomingCoachLines({ ...last, seconds: 12 })).toEqual(['Five seconds left!', finishCue])
    expect(upcomingCoachLines({ ...last, seconds: 4 })).toEqual([finishCue])
    const rest = { ...taps, phase: 'rest', seconds: 15 }
    expect(upcomingCoachLines(rest)).toContain(coachIntro({ ...taps, phase: 'ready' }).text)
  })

  it('prepares a short stop and the upcoming foot even when circling back to a skipped set', () => {
    const drill = { ...taps.drill, id: 'touches', restSec: 3 }
    const row = { ...taps.row, drillId: drill.id, side: 'right', target: 3 }
    const next = { ...row, id: 'skipped', side: 'left' }
    const state = { ...taps, seconds: 3, row, drill, sessionRows: [next, row], assignment: { drills: [drill] } }
    expect(upcomingCoachLines(state)).toEqual(['Rest.', expect.stringMatching(/Left foot.*3 seconds/)])
    expect(coachCue(state, { ...state, row: next, phase: 'rest' })).toEqual({ text: 'Rest.', sound: 'rest' })
  })

  it('prepares the exact first briefing while warming up, without repeating the warm-up', () => {
    const cue = 'Warm up for 4 minutes with easy marching.'
    const drill = { ...taps.drill, instructions: 'Setup: ' + cue + ' Put down two cones.\nTap the ball.' }
    const state = { ...taps, drill, phase: 'warmup', warmup: { cue, durationSec: 240 }, seconds: 240 }
    const [first, reminder] = upcomingCoachLines(state)
    expect(first).toBe(coachIntro({ ...taps, drill, phase: 'ready', handledWarmupCue: cue }).text)
    expect(first).toMatch(/toe taps.*40 seconds.*two cones.*tap the ball/i)
    expect(first).not.toMatch(/marching/i)
    expect(reminder).toMatch(/Halfway/)
  })

  it.each([0, 30])('prepares the next drill before a %i second rest or a skip', restSec => {
    const drill = { ...taps.drill, id: 'taps', restSec }
    const nextDrill = { id: 'passes', mode: 'reps', title: 'Target passes', instructions: 'Pass to a wall.' }
    const row = { ...taps.row, drillId: drill.id }
    const next = { id: 'next', drillId: nextDrill.id, side: 'right', mode: 'reps', setNumber: 1, target: 7 }
    const state = { ...taps, drill, row, completedCount: 0, totalCount: 2,
      sessionRows: [row, next], assignment: { drills: [drill, nextDrill] } }
    const lines = upcomingCoachLines(state)
    const instruction = coachIntro({ ...state, drill: nextDrill, row: next }).text
    expect(lines.at(-1)).toBe(instruction)
    expect(instruction).toMatch(/target passes.*right foot.*7 reps.*pass to a wall/i)
    expect(lines.some(text => text.startsWith('Rest'))).toBe(restSec > 0)
  })

  it('keeps even a short target out of the briefing and gives the correct side again on resume', () => {
    const next = work({
      title: 'Ball rolls', instructions: 'Setup: Set out a ball.\nRoll the ball back.', mode: 'time', durationSec: 3
    }, 'left')
    const ready = { ...next, phase: 'ready', seconds: null }
    expect(coachIntro(ready).text).toMatch(/Ball rolls.*Left foot.*3 seconds.*Set out a ball.*Roll the ball back/)
    expect(coachCue(taps, ready)).toBeNull()
    expect(coachCue(ready, next)).toBeNull()
    const later = { ...ready, row: { ...ready.row, setNumber: 2, side: 'right' } }
    expect(coachIntro(later).text).toBe('Set 2. Right foot. 3 seconds.')
    expect(coachIntro(later, { resume: true }).text).toBe('Right foot. Pick up where you left off.')
    expect(coachIntro(later, { replay: true }).text).toMatch(/Right foot.*Roll the ball back/)
  })

  it('calls the next foot across rest, keeps pauses quiet and allows an explicit replay while paused', () => {
    const state = { ...taps, phase: 'rest', seconds: 20, row: { ...taps.row, id: 'second', side: 'right' } }
    expect(coachCue(taps, state)).toMatchObject({ sound: 'rest', text: expect.stringMatching(/20 seconds.*right foot/i) })
    const paused = { ...state, phase: 'ready', seconds: null, paused: true }
    expect(coachCue(state, paused)).toBeNull()
    expect(coachCue(paused, paused, { replay: true }).text).toMatch(/Right foot.*toe taps/)
    expect(coachCue(paused, { ...paused, blocked: true }, { replay: true })).toBeNull()
  })

  it('offers a single heads up on longer rests and a halfway cue in long warmups and cooldowns', () => {
    const rest = { ...taps, phase: 'rest', seconds: 10, totalSeconds: 30, row: { ...taps.row, side: 'left' } }
    const before = { ...rest, seconds: 11 }
    expect(coachCue(before, rest)).toMatchObject({ optional: true, text: expect.stringMatching(/Ten seconds.*Get ready/i) })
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
    expect(coachIntro(warmup).text).toContain('easy marching')
    const cooldown = { phase: 'cooldown', cooldown: { cue: 'Walk easily.', begun: false } }
    expect(coachIntro(cooldown).text).toMatch(/Walk easily/)
    for (const interval of [warmup, cooldown]) {
      expect(coachCue({ ...interval, seconds: 1 }, { ...interval, seconds: 0 })).toBeNull()
    }
    expect(coachCue(taps, { phase: 'complete' })).toBeNull()
    const saved = { phase: 'complete', saved: true }
    expect(coachCue(taps, saved)).toEqual({ sound: 'finish', text: finishCue })
    expect(coachCue(saved, saved)).toBeNull()
  })

  it('offers a guided minute for free practice and skips links, identifiers and overlong text', () => {
    const state = work({
      title: 'Drill 123456789012', mode: 'practice',
      instructions: 'Visit https://example.com for steps. ' + 'word '.repeat(500)
    })
    const cue = coachIntro(state)
    expect(cue.text).not.toMatch(/12345|https|word|seconds|reps/)
    expect(cue.text).toMatch(/One minute.*drill guide/)
    expect(coachCue(state, { ...state, practiceSeconds: 60 })).toBeNull()
  })
})
