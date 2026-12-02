// Shared practices already carry the coach's note and first drill's instructions.
const sentences = (text = '') => text.split(/(?<=[.!?])\s+|\n+/).map((part) => part.trim())
const beforeSession = /^before (?:the|this) (?:session|practice),?\s+/i
const warmupLead = /^(?:warm[ -]up\b(?!\s+(?:is|was|again)\b)|warm[- ]?up\s*:|start with (?:a |an )?(?:\d+[ -](?:minute|second)[ -])?warm[ -]?up\b)/i
// A single duration can appear before or after the movement. For ranges or
// instructions per side, keep the written cue and let the player time it.
function cueSeconds(cue) {
  if (/\d\s*(?:[-–—]|to|or|\.)\s*\d|\b(?:each|per) (?:side|foot|leg|round|set)\b/i.test(cue)) return null
  const durations = [...cue.matchAll(/\b(\d+)[ -]*(min(?:ute)?s?|sec(?:ond)?s?)\b/gi)]
  if (!durations.length || durations.length > 2) return null
  if (durations.length === 2) {
    const [minutes, seconds] = durations
    const between = cue.slice(minutes.index + minutes[0].length, seconds.index)
    if (!/^min/i.test(minutes[2]) || !/^sec/i.test(seconds[2]) || !/^\s*(?:and\s+)?$/i.test(between)) return null
  }
  const total = durations.reduce((sum, match) => sum + Number(match[1]) * (/^min/i.test(match[2]) ? 60 : 1), 0)
  return total > 0 && total <= 86400 ? total : null
}

function warmupFrom(line) {
  const directive = line.replace(beforeSession, '')
  if (!warmupLead.test(directive) || /\b(?:optional|if needed|if you like)\b/i.test(directive)) return null
  const cue = directive.split(/,?\s+then\s+(?:complete|start|begin)\b/i)[0].trim()
  return { cue: cue.charAt(0).toUpperCase() + cue.slice(1), durationSec: cueSeconds(cue) }
}

export function prescribedWarmup(practice) {
  const first = practice?.drills?.[0]
  if (!first || first.mode === 'watch' || /\bwarm[ -]?up\b/i.test(first.title)) return null
  const fromNote = sentences(practice.note).map(warmupFrom).find(Boolean)
  const paragraphs = (first.instructions || '').split(/\n+/).map((line) => line.trim())
  const setup = paragraphs.filter((line) => /^setup:\s*/i.test(line))
  const cues = setup.length ? setup.map((line) => line.replace(/^setup:\s*/i, '')) : paragraphs.slice(0, 1)
  const fromSetup = cues.flatMap(sentences).map(warmupFrom).find(Boolean)
  if (!fromNote) return fromSetup || null
  if (!fromSetup) return fromNote
  if (fromNote.durationSec !== null && fromSetup.durationSec !== null && fromNote.durationSec !== fromSetup.durationSec)
    return fromNote
  const cue = fromSetup.cue.length > fromNote.cue.length ? fromSetup.cue : fromNote.cue
  return { cue, durationSec: fromNote.durationSec ?? fromSetup.durationSec }
}

// Only end-of-practice directions qualify. Rest between sets and shooting finishes
// can also mention a duration, but neither describes a cooldown.
function cooldownFrom(line) {
  const text = line.replace(/^(?:focus|setup|instructions):\s*/i, '')
  if (/\b(?:no|skip|optional|instead of)\s+(?:the |a )?cool[ -]?down\b/i.test(text)) return null
  if (/\b(?:optional|if needed|if you like|between (?:sets|drills)|not (?:needed|required|including))\b/i.test(text)) return null
  const ending = /^(?:after (?:the |your )?(?:last|final) (?:set|drill)|at the end of (?:the |your )?(?:practice|session))[, :]*/i
  const directive = text.replace(ending, '').trim()
  const explicit = /^cool[ -]?down\b(?!\s+(?:is|was|again)\b)/i.test(directive)
  const movement = /^(?:walk|jog|stretch|breathe)\b/i
  let cue
  if (explicit || (directive !== text && movement.test(directive))) cue = directive
  else {
    const finish = /^finish (?:with|by) (.+)/i.exec(directive)?.[1]
    if (finish && /^(?:(?:a|an) )?(?:(?:easy|gentle|slow|light)|[0-9]+[ -](?:minute|second)s?)[ -]/i.test(finish) &&
        /\b(?:walk|jog|stretch|cool[ -]?down)\b/i.test(finish)) cue = directive
    // Existing practice passes include this short prescription within the total estimate.
    const summary = /\bincluding\b[^.!?]*?\b(?:an? )?(easy \d+[ -](?:minute|second)s? finish)\b/i.exec(text)
    if (!cue && summary) cue = summary[1]
  }
  return cue ? { cue: cue.charAt(0).toUpperCase() + cue.slice(1), durationSec: cueSeconds(cue) } : null
}

export function prescribedCooldown(practice) {
  const last = practice?.drills?.at(-1)
  if (!last || practice.drills.every(drill => drill.mode === 'watch') ||
      /(?:^|-)cooldown$/.test(last.id || '') || /\bcool[ -]?down\b|^easy walk and reset$/i.test(last.title)) return null
  const detail = sentences(last.instructions).map(cooldownFrom).find(Boolean)
  const note = sentences(practice.note).map(cooldownFrom).find(Boolean)
  if (!detail || !note) return detail || note || null
  if (note.durationSec != null && detail.durationSec != null && note.durationSec !== detail.durationSec) return note
  return { cue: detail.cue, durationSec: detail.durationSec ?? note.durationSec }
}

// Keep the rest of the setup, including any instruction following "then".
export function remainingSetup(line, handledCue) {
  if (!handledCue) return line
  return sentences(line).map((sentence) => {
    if (warmupFrom(sentence)?.cue !== handledCue) return sentence
    const tail = sentence.match(/,?\s+then\s+((?:complete|start|begin)\b.*)/i)?.[1]
    return tail ? tail.charAt(0).toUpperCase() + tail.slice(1) : ''
  }).filter(Boolean).join(' ')
}

export function coachTotalMinutes(note) {
  for (const sentence of sentences(note)) {
    const match = /^(?:allow(?:\s+(?:about|around))?|plan for(?: about)?|total(?:\s+(?:practice|session))?(?:\s+time)?\s*:)\s*(\d+)(?:\s*(?:[-–—]|to)\s*(\d+))?\s*(?:minutes?|mins?)\b(?:\s+(?:including|in total|overall|for (?:the|this) (?:practice|session))\b[^.!?]*)?[.!?]?$/i.exec(sentence)
    if (!match) continue
    const low = Number(match[1])
    const high = Number(match[2] || low)
    if (low > 0 && high >= low && high <= 1440) return low === high ? String(low) : `${low}–${high}`
  }
  return null
}
