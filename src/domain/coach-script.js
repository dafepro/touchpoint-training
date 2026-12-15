import { activeGuidance, coachingBrief } from './drill-guidance.js'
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
    .replace(/(\d)\s*×\s*(\d)/g, '$1 by $2').replace(/(\d)\s*m\b(?=[- ](?:long|wide|area|gate|gap|target|rectangle|square|lane|clear|outdoor|layout))/gi, '$1 meter')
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
  let move = spokenLine(nameSide(fieldPhrases.get(steps) || steps, row), 40)
  const setup = move.startsWith('Lie on your back') ? layout.split('Lie on your back')[0] : layout
  if (setup.includes('Start in a high plank')) move = move.replace('High plank. Hands under shoulders. ', '')
  if (setup.includes('Place your back against the wall')) move = move.replace('Back against the wall. ', '')
  const layoutCue = spokenLine(nameSide(setup, row), 30)
  const first = move.split(/(?<=[.!?])\s+/)[0]
  if (first && layoutCue.toLowerCase().endsWith(first.toLowerCase()) && first.length < move.length)
    move = move.slice(first.length).trim()
  return { setup: layoutCue, move: move || 'Check the drill guide for the steps.' }
}

function withSetup(intro, setup, task) {
  const full = lines(intro, setup && !task.includes(setup) && setup, task)
  return fits(full, 56) ? full : lines(intro, task)
}

// A briefing has no start signal and no time limit. The controller waits for
// actual playback to end before playing the three count and starting work.
export const countIn = ['Three.', 'Two.', 'One.', 'Go!']
export const finishCue = 'Full time! Nice work. What was your favorite move today?'

export function coachIntro(state, { replay = false, resume = false } = {}) {
  const { phase, row, drill, warmup, cooldown } = state
  if (phase === 'warmup' || phase === 'cooldown') {
    if (resume && !replay) return { text: 'Pick up where you left off.' }
    const interval = warmup || cooldown
    const cue = spokenLine(interval.cue) || (warmup ? 'Time to warm up.' : 'Time to cool down.')
    return { text: lines(cue, interval.durationSec == null && 'One minute. Get ready!') }
  }
  if (!drill || drill.mode === 'watch') return null
  const mode = row?.mode || drill.mode
  const side = sideOf(state)
  if (resume && mode !== 'reps' && !replay) return { text: lines(side, 'Pick up where you left off.') }
  const { setup, move } = directions(state)
  const short = row?.setNumber > 1 && !replay
  const name = short ? `Set ${row.setNumber}.` : titleOf(drill)
  const intro = lines(name, side)
  if (mode === 'reps') {
    const amount = count(row?.target || drill.reps, 'rep') + '.'
    const task = lines(!short && move, 'Tap Done after your last rep.')
    return { text: withSetup(lines(intro, amount), !short && setup, task) }
  }
  const dose = mode === 'practice' ? 'One minute' : duration(row?.target || drill.durationSec)
  if (short) return { text: lines(intro, dose + '.') }
  return { text: withSetup(lines(intro, dose + '.'), setup, move) }
}

const shortRest = 'Rest.'

export function startCues({ phase, drill, finalRow }) {
  // Generating even one word can outlast a three-second round on a slow
  // device. Have it ready before the first beat, in the selected voice.
  if (phase !== 'warmup' && phase !== 'cooldown' && !finalRow && drill?.restSec > 0 && drill.restSec <= 5)
    return [...countIn, shortRest]
  return countIn
}

function rest(previous, state) {
  const { seconds, completedCount, totalCount } = state
  if (!(seconds > 0)) return null
  // A very short recovery needs the stop signal immediately. The next
  // briefing names the foot before starting the new set.
  if (seconds <= 5) return { text: shortRest, sound: 'rest' }
  const time = `Rest for ${duration(seconds)}.`
  let progress = ''
  if (seconds >= 12 && previous?.phase === 'working' && completedCount > previous.completedCount) {
    if (completedCount === 1) progress = 'First set done!'
    else if (completedCount === totalCount - 1) progress = 'One set left!'
    else if (completedCount === Math.ceil(totalCount / 2)) progress = 'Half the sets done!'
  }
  return { text: lines(time, progress, sideOf(state)), shortText: shortRest, sound: 'rest' }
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

// Counts always mean a start. Use a distinct verbal warning near the end
// so a player who isn't looking never hears two identical countdowns.
export function coachCue(previous, state, { replay = false } = {}) {
  if (state.blocked || (state.paused && !replay)) return null
  const { phase, row, seconds, drill, saved } = state
  if (saved) return previous?.saved ? null : { text: finishCue, sound: 'finish' }
  const changed = !previous || previous.phase !== phase || previous.row?.id !== row?.id ||
    previous.drill?.id !== drill?.id || previous.paused || previous.blocked
  if (phase === 'rest' && (changed || replay)) return rest(previous, state)
  if (phase === 'review') return changed ? { text: 'Check your time on your phone.' } : null
  if (replay || (changed && phase === 'working' && row?.mode === 'reps' &&
      (!previous?.blocked || previous.phase !== phase || previous.row?.id !== row.id))) return coachIntro(state, { replay })
  if (changed || seconds == null || previous.seconds !== seconds + 1) return null
  if (phase === 'rest' && seconds === 10 && state.totalSeconds >= 30)
    return { text: 'Ten seconds. Get ready!', optional: true }
  if (phase === 'warmup' && seconds >= 30 && seconds === Math.floor(state.warmup.durationSec / 2))
    return { text: 'Halfway through the warm up. Keep it easy.', optional: true }
  if (phase === 'cooldown' && seconds >= 30 && seconds === Math.floor(state.cooldown.durationSec / 2))
    return { text: 'Think of one move you want to try in your next game.', optional: true }
  if (phase !== 'working' || !['time', 'practice'].includes(row?.mode)) return null
  const target = row.target || state.totalSeconds
  if (seconds === 5 && target >= 15) return { text: 'Five seconds left!', optional: true }
  if (seconds >= 10 && seconds === Math.floor(target / 2))
    return { text: `Halfway! ${challenge(state)}`, optional: true }
  return null
}

// Synthesize likely upcoming lines while there is time to spare. The live
// state machine still decides what to say, so skipping or editing a rest cannot
// play an obsolete instruction. Nothing from this lookahead is persisted.
export function upcomingCoachLines(state) {
  const { phase, row, drill, sessionRows, assignment, seconds } = state
  const lines = new Set()
  function briefing(nextRow = row, nextDrill = drill) {
    const intro = coachIntro({ ...state, phase: 'ready', row: nextRow, drill: nextDrill })
    if (intro) lines.add(intro.text)
  }
  function at(n) {
    if (n == null || n <= 0 || n >= seconds) return
    const cue = coachCue({ ...state, seconds: n + 1 }, { ...state, seconds: n })
    if (cue?.text) lines.add(cue.text)
  }
  if (phase === 'rest') {
    briefing()
    at(10)
  } else if (phase === 'working') {
    at(Math.floor((row?.target || state.totalSeconds) / 2))
    at(5)
    const pos = sessionRows?.findIndex(s => s.id === row?.id)
    const pending = s => s.status !== 'done' && s.id !== row.id
    const following = pos >= 0 && (sessionRows.slice(pos + 1).find(pending) || sessionRows.find(pending))
    const nextDrill = following && assignment?.drills?.find(d => d.id === following.drillId)
    if (nextDrill) {
      if (drill.restSec > 0) {
        const cue = rest(state, { ...state, seconds: drill.restSec, row: following,
          drill: nextDrill, completedCount: state.completedCount + 1 })
        if (cue) lines.add(cue.text)
      }
      // A player can skip even a long rest, or go straight to the next set.
      briefing(following, nextDrill)
    } else if (state.completedCount === state.totalCount - 1) lines.add(finishCue)
  } else if (phase === 'cooldown' || phase === 'warmup') {
    if (phase === 'warmup') briefing()
    at(Math.floor((state.cooldown || state.warmup).durationSec / 2))
    if (phase === 'cooldown') lines.add(finishCue)
  }
  return [...lines]
}
