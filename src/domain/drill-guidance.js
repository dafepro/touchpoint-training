import { standardMovementCue } from './standard-workouts.js'
import { remainingSetup } from './practice-timing.js'

const sentences = text => text.split(/(?<=[.!?])\s+/).filter(Boolean)
const setupPrefix = /^setup:\s*/i
const focusPrefix = /^focus:\s*/i
const creditPrefix = /^(?:Demonstration:|Video by )/i
const reminder = 'Practice at your own pace; open the demonstration whenever you need a reminder.'
const focusLead = /^(?:keep |focus on |aim for |remember )/i
const equipmentLead = /^(?:bring|gather|use|set out|place|put|arrange|mark)\b/i
const equipmentNoun = /\b(?:balls?|cones?|markers?|mats?|gates?|square|rectangle|lane)\b/i
const movementVerb = /\b(?:walk|jog|run|march|step|touch|tap|dribble|pass|shoot|roll|turn|stop|hold|lift|alternate|shuffle|hop|kick|receive|guide|push)\b/i
const hold = /\b(?:hold|pause)\b[^.!?]*?\b(?:\d+(?:[.–-]\d+)?|one|two|three|four|five)[ -]*(?:sec(?:ond)?s?|counts?)\b/i
const side = /\b(?:left|right|both|same|other|opposite|alternate|alternating|switch|swap|change|each)\b[^.!?]*?\b(?:feet|foot|legs?|sides?)\b/i
const executionDetail = line => hold.test(line) || side.test(line)
const kitLabel = tag => {
  const text = tag.replace(/^futbol:/, '').replace(/[-_]/g, ' ')
  return text.charAt(0).toUpperCase() + text.slice(1)
}

// Only treat a bare equipment sentence as setup when it has no movement of its own.
function equipmentOnly(line) {
  return equipmentLead.test(line) && equipmentNoun.test(line) &&
    !movementVerb.test(line) && !/\b(?:to|then|while|with your)\b/i.test(line)
}

function beginsMovement(line) {
  const directive = line.replace(/^(?:slowly|gently|carefully)\s+/i, '')
  return directive.search(movementVerb) === 0
}

export function coachingBrief(drill, handledWarmupCue) {
  const paragraphs = (Array.isArray(drill.instructions) ? drill.instructions : [drill.instructions || ''])
    .flatMap(text => text.split(/\n+/)).map(text => text.trim()).filter(Boolean)
  const steps = [], focus = [], credit = [], setup = [], reminders = []
  const hasSeparateDirections = paragraphs.some(text =>
    !setupPrefix.test(text) && !focusPrefix.test(text) && !creditPrefix.test(text) && text !== reminder)
  for (const paragraph of paragraphs) {
    let lines = sentences(paragraph)
    if (setupPrefix.test(paragraph)) {
      lines = sentences(paragraph.replace(setupPrefix, ''))
      // Early library entries put the whole guide after “Setup:” on one line.
      // Coach and personal drills can instead have a multi-sentence setup of their own.
      let split = lines.length
      if (!hasSeparateDirections && lines.length > 1) {
        if (standardMovementCue(drill)) split = 1
        else {
          const movement = lines.findIndex((line, index) => index > 0 && beginsMovement(line))
          if (movement > 0) split = movement
        }
      }
      const preparation = remainingSetup(lines.slice(0, split).join(' '), handledWarmupCue)
      if (preparation) setup.push(preparation)
      lines = lines.slice(split)
    }
    let inFocus = false
    for (const line of lines) {
      if (focusPrefix.test(line)) inFocus = true
      if (creditPrefix.test(line)) credit.push(line)
      else if (line === reminder) reminders.push(line)
      else if (inFocus || (focusLead.test(line) && !executionDetail(line))) focus.push(line.replace(focusPrefix, ''))
      else {
        const step = remainingSetup(line, handledWarmupCue)
        if (step) steps.push(step)
      }
    }
  }
  // Preserve a lone direction exactly as written. Only move a setup preamble
  // aside when a separate direction follows it.
  while (steps.length > 1 && equipmentOnly(steps[0])) setup.push(steps.shift())
  const requirements = drill.metadata?.requirements
  const kit = (requirements?.equipment || []).map(kitLabel)
  if (requirements?.space) kit.push(`${requirements.space.lengthM} × ${requirements.space.widthM} m`)
  return { steps, focus, credit, setup, kit, reminders }
}

export function activeGuidance(drill, brief) {
  const authored = standardMovementCue(drill)
  if (authored) return { heading: 'Do the drill', cue: authored, details: [] }
  const cue = brief.steps[0] || brief.focus[0]
  const startsInPosition = /^(?:lie|sit|stand|kneel|start (?:on|in|with))\b/i.test(cue)
  const details = [...new Set([
    ...brief.steps.filter((line, index) =>
      executionDetail(line) || /^(?:then\b|next,)/i.test(line) ||
      (startsInPosition && hold.test(brief.steps[index + 1] || ''))),
    ...brief.focus.filter(executionDetail)
  ])].filter(line => line !== cue)
  return { heading: brief.steps.length ? 'Do the drill' : 'Focus', cue, details }
}
