export const COACH_VOICES = [
  { id: 'max', name: 'Max' },
  { id: 'danny', name: 'Danny' },
  { id: 'serena', name: 'Serena' }
]

const preference = 'quicktrack-training:coach-voice'
const valid = id => COACH_VOICES.some(voice => voice.id === id)

export function getCoachVoice() {
  try {
    const id = localStorage.getItem(preference)
    if (valid(id)) return id
  } catch {
    // The coach can still run if this browser blocks storage.
  }
  return COACH_VOICES[0].id
}

export function saveCoachVoice(id) {
  if (!valid(id)) return false
  try {
    localStorage.setItem(preference, id)
    return true
  } catch {
    return false
  }
}
