import { describe, expect, it } from 'vitest'
import { standardDrills } from './standard-workouts.js'
import { movementSequence } from './movement-sequence.js'

describe('local movement instructions', () => {
  it('retains the prescribed hold from the coach', () => {
    const frames = movementSequence({ title: 'Glute bridges', instructions:
      'Setup: Lie on your back, knees bent, feet flat.\nLift your hips. Hold for 3 seconds, then lower slowly.' })
    expect(frames.map(f => f.pose)).toEqual(['bridge-low', 'bridge-lift', 'bridge-lower'])
    expect(frames[2].text).toBe('Hold for 3 seconds, then lower slowly.')
  })

  it('uses the written directions for an unfamiliar custom variation', () => {
    const drill = { title: 'Mountain climbers', instructions: 'March in place. Tap each knee with the opposite hand.' }
    expect(movementSequence(drill)).toEqual([
      { text: 'March in place.' }, { text: 'Tap each knee with the opposite hand.' }
    ])
    const variation = { title: 'Single-leg glute bridges', instructions: 'Start with feet flat. Lift your hips and one heel, then lower.' }
    expect(movementSequence(variation).every(step => !step.pose)).toBe(true)
    expect(movementSequence({ title: 'One cue', instructions: 'Stand tall.' })).toEqual([{ text: 'Stand tall.' }])
  })

  it('keeps shot and pass diagrams tied to the public starter directions', () => {
    const starters = standardDrills()
    const shot = starters.find(d => d.media.id === 'no-video-skill-shoot-still')
    expect(movementSequence(shot).map(f => f.pose)).toEqual(['gate-aim', 'gate-strike', 'gate-collect'])
    const pass = starters.find(d => d.media.id === 'no-video-skill-pass-gate')
    expect(movementSequence(pass).every(f => f.pose.startsWith('gate-pair-'))).toBe(true)
    expect(movementSequence({ ...shot, instructions: 'Roll the ball backwards.' })).toEqual([{ text: 'Roll the ball backwards.' }])
    expect(starters.every(d => movementSequence(d).some(f => f.text?.trim()))).toBe(true)
  })
})
