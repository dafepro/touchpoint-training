// Only public, shipped drills are eligible. Never render private coach briefs,
// recipient information, player names or user-created drills into this pack.
import { readFileSync } from 'node:fs'
import { standardWorkouts } from '../../src/domain/standard-workouts.js'
import { coachIntro, coachCue, countIn, finishCue } from '../../src/domain/coach-script.js'
import { prescribedCooldown, prescribedWarmup } from '../../src/domain/practice-timing.js'

const builtin = JSON.parse(readFileSync(new URL('../../public/practice-additions.json', import.meta.url)))
const lines = new Set([...countIn, finishCue, 'Rest.', 'Check your time on your phone.',
  'Five seconds left!', 'Ten seconds. Get ready!',
  'Halfway through the warm up. Keep it easy.', 'Think of one move you want to try in your next game.'])
const add = cue => { if (cue?.text) lines.add(cue.text) }
for (const { assignment } of [...builtin.practices, ...standardWorkouts]) {
  const warmup = prescribedWarmup(assignment)
  const cooldown = prescribedCooldown(assignment)
  if (warmup) add(coachIntro({ phase: 'warmup', warmup }))
  if (cooldown) add(coachIntro({ phase: 'cooldown', cooldown }))
  for (const drill of assignment.drills) {
    if (drill.mode === 'watch') continue
    const { mode, sets, reps, durationSec } = drill
    for (const side of drill.side === 'each' ? ['left', 'right'] : [null]) {
      for (let setNumber = 1; setNumber <= sets; setNumber++) {
        const row = { mode, setNumber, side, target: durationSec || reps }
        const state = { drill, row, phase: 'working' }
        add(coachIntro(state))
        if (warmup) add(coachIntro({ ...state, handledWarmupCue: warmup.cue }))
        add(coachIntro(state, { resume: true }))
        if (mode === 'time') {
          const seconds = Math.floor(durationSec / 2)
          add(coachCue({ ...state, seconds: seconds + 1 }, { ...state, seconds }))
        }
      }
    }
  }
}
for (const seconds of [10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60, 75, 90, 120]) {
  for (const completedCount of [0, 1, 3, 5]) {
    const rest = { seconds, phase: 'rest', completedCount, totalCount: 6, row: {} }
    const previous = { phase: 'working', completedCount: completedCount - 1 }
    add(coachCue(previous, rest))
    if (![10, 15, 30].includes(seconds)) continue
    for (const side of ['left', 'right']) {
      for (const instructions of ['foot', 'leg shown for this set'])
        add(coachCue(previous, { ...rest, row: { side }, drill: { instructions } }))
    }
  }
}
// The four original public video drills use self-paced rounds. Only spoken
// movement cues belong in this dictionary, never media or a catalog snapshot.
for (const line of [
  'Two-cone control. One minute. Move around two cones using the roll-stop and step-over patterns.',
  'Wall first touch. One minute. Pass against a wall, receive the rebound, and move the ball across your marked area before returning the pass.',
  'Cone footwork patterns. One minute. Work along a line of cones using the footwork patterns in the demonstration.',
  'Ball mastery 10-drill guide. One minute. Use a ball and four cone markers. Choose a pattern from the ten-drill guide and practice it at your own pace, then try another when you are ready.'
]) lines.add(line)
console.log(JSON.stringify([...lines], null, 2))
