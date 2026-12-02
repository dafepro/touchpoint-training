// Shared practices already carry the coach's note and first drill's instructions.
const sentences = (text = '') => text.split(/(?<=[.!?])\s+|\n+/).map((part) => part.trim())
const beforeSession = /^before (?:the|this) (?:session|practice),?\s+/i
const warmupLead = /^(?:warm[ -]up\b(?!\s+(?:is|was|again)\b)|warm[- ]?up\s*:|start with (?:a |an )?(?:\d+[ -](?:minute|second)[ -])?warm[ -]?up\b)/i
// A single duration can appear before or after the movement. For ranges or
// instructions per side, keep the written cue and let the player time it.
function warmupSeconds(cue) {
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
  return { cue: cue.charAt(0).toUpperCase() + cue.slice(1), durationSec: warmupSeconds(cue) }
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
