import { activeGuidance, coachingBrief } from './drill-guidance.js'
import { standardMovementCue } from './standard-workouts.js'

const frame = (pose, text) => ({ pose, text })
const sentences = text => text.split(/(?<=[.!?])\s+/).map(line => line.trim()).filter(Boolean)

// Each diagram depicts a specific movement. Require both the exercise name and
// its directions before showing it for a coach or custom drill.
function illustratedMovement(drill, brief) {
  const title = (drill.title || '').trim().toLowerCase()
  const directions = [...brief.setup, ...brief.steps, ...brief.focus].flatMap(sentences)
  const find = pattern => directions.find(line => pattern.test(line))
  const text = directions.join(' ')
  if (/^(?:bodyweight )?glute bridges?$/.test(title) && /feet flat/i.test(text) && /(?:lift|raise) your hips/i.test(text) && /lower/i.test(text)) {
    return [
      frame('bridge-low', 'Lie on your back with knees bent and feet flat.'),
      frame('bridge-lift', 'Press through both feet and lift your hips.'),
      frame('bridge-lower', find(/(?:pause|hold)[^.!?]+lower/i) || find(/lower/i))
    ]
  }
  if (/^(?:two[- ]foot )?pogos?(?: jumps?)?$/.test(title) && /two-foot hops/i.test(text) && /land/i.test(text)) {
    return [
      frame('hop-ready', 'Stand with both feet under your hips.'),
      frame('hop-lift', 'Use a small ankle spring to hop from both feet.'),
      frame('hop-land', find(/land quietly/i) || 'Land on both feet in the same spot.')
    ]
  }
  if (/^mountain climbers?$/.test(title) && /high plank/i.test(text) && /knee/i.test(text) && /alternat/i.test(text)) {
    return [
      frame('plank', 'Start in a high plank with hands under your shoulders.'),
      frame('knee-drive', 'Bring one knee toward your chest.'),
      frame('knee-switch', 'Return that foot, then bring the other knee forward.')
    ]
  }
  if (/^wall sits?$/.test(title) && /back against the wall/i.test(text) && /slide/i.test(text) && /stand/i.test(text)) {
    return [
      frame('wall-stand', 'Put your back against the wall and walk your feet forward.'),
      frame('wall-hold', 'Slide down to a comfortable depth. Hold with both feet flat.'),
      frame('wall-rise', 'Slide back up to stand, then rest.')
    ]
  }
  if (/^(?:alternating )?toe taps?$/.test(title) && /\bball\b/i.test(text) && /alternat|switch.*feet/i.test(text)) {
    return [
      frame('tap-start', 'Start with the ball still in front of you.'),
      frame('tap-left', 'Touch the top of the ball lightly with one foot.'),
      frame('tap-right', 'Switch feet and tap with the other foot.')
    ]
  }
  if (/\binside\b.*\boutside\b|\boutside\b.*\binside\b/.test(title) && /four cones/i.test(text) && /line/i.test(text) && /same foot/i.test(text) && /back/i.test(text)) {
    return [
      frame('cones-line', 'Set four cones in a straight line with room to turn.'),
      frame('cones-weave', 'Use the inside and outside of the same foot to guide the ball along the line.'),
      frame('cones-return', 'Turn and come back using the same foot for this interval.')
    ]
  }
  if (/cone circuit/.test(title) && /four cones/i.test(text) && /middle/i.test(text) && /both feet/i.test(text) && /change direction/i.test(text)) {
    return [
      frame('cones-square', 'Place four cones in a square and one in the middle.'),
      frame('cones-center', 'Use both feet to dribble around the middle and outside cones.'),
      frame('cones-turn', 'Change direction and repeat with the ball close.')
    ]
  }
}

// These public starter drills have known layouts. Shared and edited practices
// keep their media IDs, so check the authored directions before reusing the art.
function starterGateSequence(drill) {
  if (!standardMovementCue(drill)) return null
  switch (drill.media.id) {
    case 'no-video-skill-shoot-prepare':
      return [frame('gate-touch', 'Walk-dribble toward the target gate.'),
        frame('gate-stop-before', 'Stop the ball before it reaches the gate.'),
        frame('gate-return', 'Turn with the ball and return to the start.')]
    case 'no-video-skill-shoot-still':
      return [frame('gate-aim', 'Check that the space beyond the gate is clear.'),
        frame('gate-strike', 'Shoot gently along the ground from 4 m with the foot for this set.'),
        frame('gate-collect', 'Walk to collect the ball.')]
    case 'no-video-skill-shoot-touch':
      return [frame('gate-touch', 'Nudge the ball forward from 5 m with the foot for this set.'),
        frame('gate-aim', 'Check that the space beyond the gate is clear.'),
        frame('gate-strike', 'Use that same foot to shoot gently through the gate.')]
    case 'no-video-skill-shoot-choose':
      return [frame('gate-double-aim', 'Name one of the two target gates.'),
        frame('gate-double-touch', 'Take two small touches to set up your shot.'),
        frame('gate-double-strike', 'Shoot gently through the chosen gate. Alternate feet and targets on the next attempt.')]
    case 'no-video-skill-pass-gate':
      return [frame('gate-pair-touch', 'Take a control touch. Your partner waits across the gate.'),
        frame('gate-pair-aim', 'Point your standing foot toward the gap.'),
        frame('gate-pair-strike', 'Pass through the gate to your partner.')]
    case 'no-video-skill-weak-target':
      return [frame('gate-aim', 'Start with the ball still and face the middle of the gate.'),
        frame('gate-strike', 'Pass through with the inside of your less comfortable foot.'),
        frame('gate-collect', 'Walk to collect the ball and reset.')]
    case 'no-video-skill-weak-route':
      return [frame('gate-touch', 'Take two small touches with your less comfortable foot.'),
        frame('gate-strike', 'Settle the ball and pass through the gate with that same foot.'),
        frame('gate-collect', 'Walk to collect the ball.')]
    case 'no-video-skill-gates-pause':
      return [frame('gate-touch', 'Approach a gate with the ball close.'),
        frame('gate-cross', 'Dribble through and stop the ball just beyond the gate.'),
        frame('gate-scan', 'Look for a different gate before moving again.')]
    case 'no-video-skill-gates-explore':
      return [frame('gate-touch', 'Walk-dribble toward a gate.'),
        frame('gate-cross', 'Go through the gate with the ball.'),
        frame('gate-scan', 'Turn in open space and look up to find the next gate.')]
    default: return null
  }
}

export function movementSequence(drill) {
  if (!drill) return []
  const brief = coachingBrief(drill)
  const illustrated = starterGateSequence(drill) || illustratedMovement(drill, brief)
  if (illustrated) return illustrated
  const { cue } = activeGuidance(drill, brief)
  // Preserve the coach's ordered directions for movements without artwork.
  // One instruction remains one step; equipment lists and credits are not moves.
  const steps = [...new Set([...(cue ? sentences(cue) : []), ...brief.steps])]
  return steps.slice(0, 3).map(text => ({ text }))
}
