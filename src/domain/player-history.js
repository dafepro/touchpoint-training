import { sessionOrigins } from './session.js'
import { drillSelectionKey } from './drill-selection.js'
import { canonicalSkillTags } from './metadata.js'

// Calendar dates are local dates, matching the day the player sees on this device.
export function localDay(value) {
  if (value == null || value === '') return null
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return null
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

export function sessionTimestamp(session) {
  const value = session.endedAt ?? session.startedAt
  return value == null ? NaN : new Date(value).getTime()
}

export function newestSessions(sessions = []) {
  return [...sessions].sort((a, b) => Number(b.status === 'active') - Number(a.status === 'active') || (sessionTimestamp(b) || 0) - (sessionTimestamp(a) || 0))
}

// Occurrence IDs can change when the same exercise is added to a new practice.
// Match its content, measurement, set and side before comparing actual work.
export function lastPracticeActual(history, drill, row, activeSession) {
  if (!drill || !row || !activeSession || drill.mode === 'watch' || !history.length) return null
  const key = drillSelectionKey(drill)
  for (const session of newestSessions(history)) {
    if (session.id === activeSession.id || session.status === 'active' || sessionTimestamp(session) > activeSession.startedAt) continue
    const matches = session.assignment.drills.filter(item => item.mode === drill.mode && drillSelectionKey(item) === key)
    if (!matches.length) continue
    const prior = matches.find(item => item.id === drill.id) || (matches.length === 1 && matches[0])
    if (!prior) return null
    const recorded = session.rows.filter(item => item.drillId === prior.id && ['stopped', 'done'].includes(item.status))
    if (!recorded.length) continue
    const sameSet = recorded.find(item => item.setNumber === row.setNumber && item.side === row.side)
    const actual = drill.mode === 'practice' ? sameSet?.practiceSeconds : sameSet?.actual
    return Number.isFinite(actual) && actual >= 0 ? actual : null
  }
  return null
}

export function sessionOriginLabel(session) {
  return session.coachAssignmentId ? sessionOrigins.assigned : sessionOrigins[session.origin]
}

export function setResults(rows = []) {
  const full = rows.filter(row => row.prescriptionMet).length
  const partial = rows.filter(row => !row.prescriptionMet && (row.status === 'done' ||
    (row.status === 'stopped' && (row.actual != null || row.practiceSeconds != null)))).length
  return { full, partial, total: rows.length }
}

export function recordedReps(rows = []) {
  const counts = rows.filter(row => row.mode === 'reps' && ['done', 'stopped'].includes(row.status) && Number.isFinite(row.actual))
  return counts.length ? counts.reduce((total, row) => total + row.actual, 0) : null
}

export function sessionPracticeTime(session) {
  let seconds = 0, measuredRows = 0, unmeasuredRows = 0
  for (const row of session.rows || []) {
    if (!['done', 'stopped'].includes(row.status) || row.mode === 'watch') continue
    const actual = row.mode === 'practice' ? row.practiceSeconds : row.mode === 'time' ? row.actual : null
    if (typeof actual === 'number' && Number.isFinite(actual) && actual >= 0) {
      seconds += actual; measuredRows++
    } else if (row.status === 'done' || row.mode === 'practice' || Number(row.actual) > 0) unmeasuredRows++
  }
  return { seconds, measuredRows, unmeasuredRows }
}

export const skillName = tag => tag.replace(/^futbol:/, '').replaceAll('-', ' ')

export function playerHistory(sessions = [], now = Date.now()) {
  const today = new Date(now)
  today.setHours(12, 0, 0, 0)
  const days = Array.from({ length: 28 }, (_, index) => {
    const date = new Date(today)
    date.setDate(date.getDate() - 27 + index)
    return { day: localDay(date), date, sessions: 0, seconds: 0, measuredRows: 0, unmeasuredRows: 0 }
  })
  const byDay = new Map(days.map(day => [day.day, day]))
  const skills = new Map()
  let completedDrills = 0, unlabelledDrills = 0
  const saved = sessions.filter(session => session.status !== 'active')
  for (const session of saved) {
    const day = byDay.get(localDay(sessionTimestamp(session)))
    if (!day) continue
    day.sessions++
    const time = sessionPracticeTime(session)
    day.seconds += time.seconds
    day.measuredRows += time.measuredRows
    day.unmeasuredRows += time.unmeasuredRows
    // A drill performed on both feet or across several sets is one exposure per session.
    const drills = new Set()
    for (const row of session.rows || []) {
      if (!['done', 'stopped'].includes(row.status) || row.mode === 'watch') continue
      const practiced = row.mode === 'practice'
        ? row.practiceSeconds > 0 || (row.status === 'done' && row.practiceSeconds == null)
        : row.actual > 0
      if (practiced) drills.add(row.drillId)
    }
    for (const id of drills) {
      completedDrills++
      const drill = session.assignment?.drills?.find(item => item.id === id)
      let tags = []
      try { tags = canonicalSkillTags(drill?.metadata) } catch { /* Unknown labels are not inferred. */ }
      if (!tags.length) unlabelledDrills++
      for (const tag of tags) skills.set(tag, (skills.get(tag) || 0) + 1)
    }
  }
  return {
    days, recentDays: days.slice(-7),
    activeDays: days.filter(day => day.sessions > 0).length,
    savedCount: saved.length,
    periodSessions: days.reduce((sum, day) => sum + day.sessions, 0),
    completedDrills, unlabelledDrills,
    skills: [...skills].map(([tag, count]) => ({ tag, label: skillName(tag), count })).sort((a, b) => b.count - a.count || a.label.localeCompare(b.label)),
  }
}
