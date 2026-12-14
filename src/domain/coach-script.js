import { activeGuidance, coachingBrief } from './drill-guidance.js'
import { nextDrillPrompt } from './field-cues.js'
import { standardMovementCue } from './standard-workouts.js'

const count = (n, unit) => `${n} ${unit}${n === 1 ? '' : 's'}`
const duration = seconds => seconds % 60 === 0 ? count(seconds / 60, 'minute') : count(seconds, 'second')
const lines = (...parts) => parts.filter(Boolean).join(' ')
const fits = (text, words) => text.length <= 450 && text.split(/\s+/).length <= words

// Leave space for the dose and next action within the English voice's limits.
// Drop an unusable sentence as a whole, never halfway through an instruction.
function spokenLine(value, limit = 35) {
  const text = (value || '').trim().normalize('NFKD').replace(/\p{Mark}/gu, '')
    .replace(/(\d)[–-](\d)/g, '$1 to $2').replace(/[‘’]/g, "'").replace(/[–—·]/g, ' ').replace(/&/g, ' and ')
    .replace(/(\d)\s*×\s*(\d)/g, '$1 by $2').replace(/(\d)\s*m\b(?=[- ](?:wide|area|gate|gap|target|rectangle|square|lane))/gi, '$1 meter')
    .replace(/\b1\s*m\b/g, '1 meter').replace(/(\d)\s*m\b/g, '$1 meters').replace(/\s+/g, ' ').trim()
  if (!/[a-z]/i.test(text) || text.length > 240 || !fits(text, limit) ||
      /\S{25,}|\d{6}|https?:|www\.|[^a-z0-9 ',.!?():;-]/i.test(text)) return ''
  return /[.!?]$/.test(text) ? text : text + '.'
}

function titleOf(drill) {
  return drill?.title?.length <= 60 ? spokenLine(drill.title, 10) : ''
}

function sideOf({ row, drill }) {
  if (!['left', 'right'].includes(row?.side)) return ''
  const limb = /leg shown for this set/i.test(standardMovementCue(drill) || drill.instructions) ? 'leg' : 'foot'
  return `${row.side === 'left' ? 'Left' : 'Right'} ${limb}.`
}

function nameSide(text, row) {
  if (!row?.side) return text
  return text.replace(/the (?:active (foot|leg)|(foot|leg) shown for this set)/gi,
    (_, active, shown) => `your ${row.side} ${active || shown}`)
}

// Give familiar movements a shorter, more playful delivery. Match the actual
// directions so a coach's change to the hold, foot or sequence takes priority.
const fieldPhrases = new Map([
  ['Press through your feet and raise your hips by squeezing your glutes. Pause for 2 seconds, then lower slowly.',
    'Lie on your back, knees bent, feet flat. Lift your hips. Freeze like a statue for 2 seconds, then lower slowly.'],
  ['Make small two-foot hops, using a quick ankle spring and a soft knee bend.',
    'Small hops on both feet. Spring from your ankles, knees soft. Land like a ninja!'],
  ['Use the inside and outside of the active foot to dribble down the line and back. Keep that same foot for the whole interval; the next interval uses the other foot.',
    'Dribble down the line and back. Inside, outside. Same foot all the way.'],
  ['Bring one knee towards your chest, return that foot, then alternate legs.',
    'High plank. Hands under shoulders. Bring one knee to your chest, step back, then switch legs.'],
  ['Slide into a comfortable squat depth and hold with both feet flat and knees following your toes. A shallower position is fine; do not force a right angle. Hold for up to 45 seconds, then stand and rest for 45 seconds before the next set.',
    'Back against the wall. Slide into a comfortable squat and hold. Feet flat, knees following your toes. Keep breathing.'],
  ['Dribble around the middle and outside cones, using both feet.',
    'Dribble around the middle and outside cones, using both feet. Change direction and repeat.']
])

function directions(state) {
  const { drill, row } = state
  const brief = coachingBrief(drill, state.handledWarmupCue || state.warmup?.cue)
  const { cue, details } = activeGuidance(drill, brief)
  // Some older starter drills put the layout in their first sentence.
  const layout = brief.setup[0] || (standardMovementCue(drill) && drill.instructions.split(/(?<=[.!?])\s+/)[0]) || ''
  // A setup sentence can precede the action and its hold. Keep the steps
  // between them so the player hears what to lift before being told to hold.
  const lastStep = brief.steps.findLastIndex(line => details.includes(line))
  const sequence = lastStep > 0 ? brief.steps.slice(0, lastStep + 1) : [cue]
  const steps = lines(...new Set([...sequence, ...details]))
  const move = spokenLine(nameSide(fieldPhrases.get(steps) || steps, row), 40)
  const setup = move.startsWith('Lie on your back') ? layout.split('Lie on your back')[0] : layout
  return { setup: spokenLine(nameSide(setup, row), 30), move: move || 'Check the drill guide for the steps.' }
}

function withSetup(intro, setup, task) {
  const full = lines(intro, setup && !task.includes(setup) && setup, task)
  return fits(full, 56) ? full : lines(intro, task)
}

function instructions(state, replay) {
  const { row, drill, seconds, finalRow } = state
  const { setup, move } = directions(state)
  const side = sideOf(state)
  const name = row?.setNumber > 1 && !replay ? `Set ${row.setNumber}.` : titleOf(drill)
  const mode = row?.mode || drill.mode
  if (mode === 'time') {
    if (!(seconds > 0)) return null
    const dose = duration(seconds) + '.'
    const shortText = seconds <= 4 ? side || 'Go!' : lines(side, dose)
    return { text: lines(name, side, dose, move), shortText, sound: 'start' }
  }
  if (mode === 'reps') {
    const dose = count(row?.target || drill.reps, 'rep') + '.'
    const finish = row?.setNumber > 1 && !replay ? 'Tap Log when done.' : 'Count your reps, then tap Log.'
    const text = withSetup(lines(name, side, dose), replay && setup, lines(move, finish))
    return { text, sound: 'start' }
  }
  if (mode === 'practice') {
    const finish = state.paused ? 'Tap Resume when ready.' : finalRow ? 'Tap Finish when done.' : 'Tap Next drill when ready.'
    return { text: withSetup(name, replay && setup, lines(move, finish)), sound: 'start' }
  }
  return null
}

function prepare(state, { replay, lead } = {}) {
  const { row, drill, paused, autoStart, seconds } = state
  const { setup, move } = directions(state)
  const intro = lines(lead, titleOf(drill), sideOf(state))
  const resume = paused || row?.status === 'stopped'
  if (autoStart && !resume && seconds > 0) {
    const starts = `Starting in ${duration(seconds)}.`
    const shortSet = drill.durationSec <= 12
    const text = withSetup(lines(intro, starts), setup, replay || shortSet ? move : '')
    return { text, shortText: lines(intro, starts) }
  }
  const action = resume ? 'Tap Resume when ready.' : 'Tap Start when ready.'
  const explain = replay || resume || drill.durationSec <= 12
  if (!explain && !setup && !row?.side && !lead) return { text: nextDrillPrompt(drill) }
  return { text: withSetup(intro, row?.setNumber > 1 && !replay ? '' : setup, lines(explain && move, action)) }
}

function rest(previous, state) {
  const { seconds, drill, row, completedCount, totalCount } = state
  if (!(seconds > 0)) return null
  const time = seconds <= 5 ? 'Rest.' : `Rest for ${duration(seconds)}.`
  const newDrill = previous?.drill?.id !== drill.id
  const next = newDrill || !row?.setNumber ? titleOf(drill) : `Set ${row.setNumber}.`
  let progress = ''
  if (seconds >= 12 && previous?.phase === 'working' && completedCount > previous.completedCount) {
    if (completedCount === 1) progress = 'First set logged!'
    else if (completedCount === totalCount - 1) progress = 'One set left!'
    else if (completedCount === Math.ceil(totalCount / 2)) progress = 'Half the sets logged!'
  }
  const preview = lines(next && `Next, ${next}`, sideOf(state))
  return { text: lines(time, progress, preview), shortText: time, sound: 'rest' }
}

// Change roles or direction only when the movement itself calls for it.
function challenge({ drill, row }) {
  const { cue = '' } = activeGuidance(drill, coachingBrief(drill))
  const second = row?.setNumber % 2 === 0
  if (/swap roles halfway/i.test(cue)) return 'Swap roles now.'
  if (/swap who leads halfway/i.test(cue)) return 'Switch leaders now.'
  if (/reverse direction halfway/i.test(cue)) return 'Turn and go the other way.'
  if (/toe taps/i.test(cue)) {
    const games = ['Imagine a sleeping goalie. Quiet taps!', 'Can you tap to a steady beat?',
      'Pretend the ball is a drum. Keep the beat soft.', 'Quiet feet! Can you keep the ball on its spot?']
    return games[((row?.setNumber || 1) - 1) % games.length]
  }
  if (/inside and outside of the active foot/i.test(cue))
    return row?.side === 'right' ? 'Make the ball sneak around every cone.' : 'Can you turn without letting the ball get away?'
  if (/hips stay level/i.test(drill.instructions)) return second ? 'Smooth steps. Keep breathing.' : 'Can you keep your hips steady?'
  if (/squat depth/i.test(cue)) return second ? 'Stay comfortable. Take an easy breath.' : 'Keep breathing. Both feet flat.'
  if (/dribble|ball touches|roll-stop/i.test(cue) && !/partner.*dribble/i.test(cue)) return second
    ? 'Think of the ball as your shadow. Keep it close.'
    : 'Can you keep the ball one step away or closer?'
  if (/\bpass\b/i.test(cue)) return 'Can you make the next pass easy to control?'
  if (/mirror/i.test(cue)) return 'Can you be your partner’s shadow?'
  return second ? 'Find your rhythm.' : 'One move at a time.'
}

function interval(state) {
  const { phase, seconds, cooldown, warmup, paused } = state
  if (phase === 'warmup' && seconds === 0) return prepare(state, { lead: 'Warm up complete.' })
  if (phase === 'cooldown' && seconds === 0) return { text: 'Full time! Tap Save practice.', sound: 'finish' }
  if (phase === 'cooldown' && !cooldown.begun)
    return { text: 'All sets logged! Tap Start cooldown when ready.', sound: 'finish' }
  const cue = spokenLine((warmup || cooldown).cue)
  const label = warmup ? 'Warm up.' : 'Cool down.'
  const action = paused ? 'Tap Resume when ready.' : seconds == null
    ? warmup ? 'Tap Start when ready.' : 'Tap Finish when done.' : ''
  return { text: lines(warmup && !paused && 'Here we go!', cue || label, action), shortText: label }
}

function tick(previous, state) {
  const { phase, row, seconds, drill, practiceSeconds } = state
  if (phase === 'working' && row?.mode === 'practice') {
    if (Math.floor(practiceSeconds) === 30 && Math.floor(previous.practiceSeconds) === 29)
      return { text: challenge(state), optional: true }
    return null
  }
  if (seconds === 0 && previous.seconds > 0 && (phase === 'warmup' || phase === 'cooldown'))
    return interval(state)
  if (seconds == null || previous.seconds !== seconds + 1) return null
  const countdown = ['One.', 'Two.', 'Three.'][seconds - 1]
  if (countdown) return { text: countdown, maxSeconds: 0.95 }
  if (phase === 'rest' && seconds === 10 && state.totalSeconds >= 30) {
    const side = sideOf(state)
    if (side) return { text: `Ten seconds. Get ready to use your ${side.toLowerCase()}`, optional: true }
    const next = row?.setNumber > 1 ? `set ${row.setNumber}.` : titleOf(drill)
    return { text: next ? `Ten seconds. Get ready for ${next}` : 'Ten seconds. Get ready!', optional: true }
  }
  if (phase === 'warmup' && seconds >= 30 && seconds === Math.floor(state.warmup.durationSec / 2))
    return { text: 'Halfway through the warm up. Keep it easy.', optional: true }
  if (phase === 'cooldown' && seconds >= 30 && seconds === Math.floor(state.cooldown.durationSec / 2))
    return { text: 'Think of one move you want to try in your next game.', optional: true }
  if (phase !== 'working' || row?.mode !== 'time' || seconds < 10) return null
  const target = row.target || drill.durationSec
  if (seconds === Math.floor(target / 2))
    return { text: `Halfway! ${challenge(state)}`, optional: true }
  return null
}

// The controller supplies observed seconds. Replayed guidance describes the
// current task, never queues missed countdowns or awards credit for work.
export function coachCue(previous, current, { replay = false } = {}) {
  if (current.blocked || (current.paused && previous && !replay)) return null
  const { phase, row, drill } = current
  const changed = !previous || replay || previous.phase !== phase || previous.row?.id !== row?.id ||
    previous.drill?.id !== drill?.id || previous.paused || previous.blocked ||
    previous.cooldown?.begun !== current.cooldown?.begun || previous.autoStart !== current.autoStart ||
    previous.saved !== current.saved
  if (!changed) return tick(previous, current)
  if (phase === 'warmup' || phase === 'cooldown') return interval(current)
  if (phase === 'complete')
    return { text: current.saved ? 'Nice work! What was your favorite move today?' : 'Full time! Tap Finish to save.', sound: 'finish' }
  if (phase === 'review') return { text: 'Check your time on your phone.' }
  if (!drill || drill.mode === 'watch') return null
  if (phase === 'ready') return prepare(current, { replay })
  if (phase === 'rest') return rest(previous, current)
  if (phase === 'working') return instructions(current, replay)
  return null
}
