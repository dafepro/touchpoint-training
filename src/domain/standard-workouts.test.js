import { describe, it, expect } from 'vitest'
import { standardWorkouts, standardDrills, standardMovementCue, workoutSummary } from './standard-workouts.js'
import { validateAssignment, createSession } from './index.js'
import { canonicalSkillTags } from './metadata.js'

describe('public starter practice library', () => {
  it('provides twenty valid, independently startable practices without approving media', () => {
    expect(standardWorkouts).toHaveLength(20)
    expect(new Set(standardWorkouts.map(item => item.assignment.id)).size).toBe(20)
    const ids = standardWorkouts.flatMap(item => item.assignment.drills.map(drill => drill.id))
    expect(new Set(ids).size).toBe(ids.length)
    for (const item of standardWorkouts) {
      expect(() => validateAssignment(item.assignment)).not.toThrow()
      expect(item.sources.length).toBeGreaterThan(0)
      expect(createSession(item.assignment, { id: 'test', now: 1000 }).rows.length).toBeGreaterThan(0)
      for (const drill of item.assignment.drills) {
        expect(drill.media.status).toBe('unavailable')
        expect(drill.media.url).toBeUndefined()
        expect(canonicalSkillTags(drill.metadata).length).toBeGreaterThan(0)
        expect(drill.metadata.requirements.participants.min).toBeGreaterThanOrEqual(1)
      }
    }
  })
  it('includes skill and movement labels in independent drill copies', () => {
    const drills = standardDrills()
    const tags = new Set(drills.flatMap(drill => canonicalSkillTags(drill.metadata)))
    for (const tag of ['agility', 'endurance', 'passing', 'shooting', 'dribbling', 'balance']) expect(tags.has(`futbol:${tag}`)).toBe(true)
    drills[0].title = 'Changed draft'
    expect(standardDrills()[0].title).not.toBe('Changed draft')
  })
  it('supplies an authored on-field cue for every standard drill, including warm-up variants', () => {
    for (const { assignment } of standardWorkouts) {
      for (const drill of assignment.drills) {
        expect(standardMovementCue(drill), drill.title).toMatch(/^(?!setup:)\S/i)
      }
    }
    const byId = new Map(standardDrills().map(drill => [drill.id, drill]))
    expect(standardMovementCue(byId.get('std-skill-mastery-easy'))).toMatch(/walk with the ball.*before each edge/i)
    expect(standardMovementCue(byId.get('std-skill-mastery-mix'))).toMatch(/four inside touches.*one gentle sole roll.*short dribble/i)
    expect(standardMovementCue(byId.get('std-move-balance-clock'))).toMatch(/leg shown.*forward, sideways, then back/i)
    expect(standardMovementCue(byId.get('std-move-balance-hold'))).toMatch(/leg shown.*hold briefly/i)
  })
  it('recognizes a copied occurrence without overriding edited or unrelated instructions', () => {
    const drill = standardDrills()[0]
    expect(standardMovementCue({ ...drill, id: 'new-occurrence', sets: 4 })).toBe(standardMovementCue(drill))
    expect(standardMovementCue({ ...drill, instructions: 'Stop at the first cone.' })).toBeUndefined()
    expect(standardMovementCue({ ...drill, media: { id: 'another-drill' } })).toBeUndefined()
  })
  it('does not let repeated preparation blocks flood the independent picker', () => {
    const drills = standardDrills()
    expect(drills.filter(drill => drill.title === 'Easy movement warm-up')).toHaveLength(1)
    expect(drills.filter(drill => drill.title === 'Easy walk and reset')).toHaveLength(1)
    expect(standardWorkouts.flatMap(item => item.assignment.drills)).toHaveLength(89)
    expect(drills.find(drill => drill.title === 'Easy movement warm-up').metadata.requirements.participants.min).toBe(1)
  })
  it('includes rest between drills and sides, but not after the final row', () => {
    for (const { assignment } of standardWorkouts) {
      const rows = createSession(assignment, { id: 'summary', now: 1000 }).rows
      const seconds = rows.reduce((sum, row, index) => sum + (row.mode === 'time' ? row.target : 0) + (index < rows.length - 1 ? assignment.drills.find(drill => drill.id === row.drillId).restSec : 0), 0)
      expect(workoutSummary(assignment).seconds).toBe(seconds)
      expect(workoutSummary(assignment).hasReps).toBe(rows.some(row => row.mode === 'reps'))
    }
  })
})
