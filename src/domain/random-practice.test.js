import { describe, expect, it } from 'vitest'
import { DEFAULT_RANDOM_CONTEXT, generateRandomPractice, mixReplacementOptions, replaceMixDrill, suggestPractice } from './random-practice.js'
import { standardDrills } from './standard-workouts.js'
import { drillFeasibility } from './metadata.js'
import { createSession } from './session.js'
import { readSavedPractices, savePractice } from './practice-builder.js'
import { practiceDuration } from './practice-preparation.js'
import { createCustomDrill } from './custom-drills.js'

const context = { setting: 'outdoor', equipment: ['ball', 'cones'], participants: { count: 1, roles: [] }, space: { lengthM: 8, widthM: 6 } }
const sample = (id, tag = 'futbol:ball-control', requirements = {}) => ({
  id, title: `Drill ${id}`, instructions: `Do ${id} at your own pace.`, mode: 'practice', sets: 1, side: 'both', restSec: null,
  media: { id: `video-${id}`, status: 'unavailable' },
  metadata: { version: 1, registryVersion: 1, tags: [tag], requirements: { settings: ['indoor', 'outdoor'], equipment: ['ball'], participants: { min: 1, max: 1, roles: [] }, space: { lengthM: 4, widthM: 3 }, ...requirements } },
})

describe('random practice proposals', () => {
  it('uses explicit conditions and excludes unknown requirements, partner and unavailable equipment', () => {
    const library = [sample('compatible'), sample('partner', undefined, { participants: { min: 2, max: 2, roles: [] } }), sample('goal', undefined, { equipment: ['goal'] }), sample('large', undefined, { space: { lengthM: 20, widthM: 20 } }), sample('indoor', undefined, { settings: ['indoor'] }), { ...sample('unknown'), metadata: undefined }]
    const result = generateRandomPractice(library, { context, seed: 'fixed' })
    expect(result.assignment.drills.map(d => d.title)).toEqual(['Drill compatible'])
    expect(result).toMatchObject({ selectedCount: 1, requestedCount: 3, eligibleCount: 1 })
    expect(result.explanation).toContain('3 requested')
    expect(() => generateRandomPractice(library, { seed: 1 })).toThrow('Choose a space')
    expect(() => generateRandomPractice(library, { context: { equipment: [] } })).toThrow('Choose a space')
  })

  it('produces deterministic distinct drills and varied shuffles without editing targets', () => {
    const library = standardDrills(), before = structuredClone(library)
    const options = { context, seed: 'playbook', now: 1000 }
    const first = generateRandomPractice(library, options)
    expect(generateRandomPractice(library, options)).toEqual(first)
    expect(first.assignment.drills).toHaveLength(3)
    expect(new Set(first.assignment.drills.map(d => d.id)).size).toBe(3)
    for (const drill of first.assignment.drills) {
      const source = library.find(item => item.title === drill.title && item.instructions === drill.instructions)
      expect(drill).toEqual({ ...source, id: drill.id })
      expect(drillFeasibility(drill, context).eligible).toBe(true)
    }
    const shuffles = Array.from({ length: 12 }, (_, seed) => generateRandomPractice(library, { context, seed, now: 1000 }).assignment.drills.map(d => d.title).join('|'))
    expect(new Set(shuffles).size).toBeGreaterThan(5)
    expect(library).toEqual(before)
    expect(createSession(first.assignment, { id: 'random-session', now: 1000 }).rows.length).toBeGreaterThanOrEqual(3)
  })

  it('deduplicates variants of the same drill and allows only actual playable demonstrations', () => {
    const a = sample('a'), b = sample('b'), c = sample('c')
    a.media = { id: 'approved', status: 'approved', path: '/media/approved' }
    b.mode = 'watch'
    const library = [a, { ...a, id: 'a-edition', sets: 1 }, b, c]
    const result = generateRandomPractice(library, { context, seed: 2, videoOnly: true })
    expect(result.assignment.drills).toHaveLength(1)
    expect(result.assignment.drills[0].title).toBe(a.title)
    expect(() => generateRandomPractice([c], { context, seed: 2, videoOnly: true })).toThrow('No video drills fit')
  })

  it('adds skill coverage before repeating a skill when compatible alternatives exist', () => {
    const library = [sample('control-a'), sample('control-b'), sample('control-c'), sample('passing', 'futbol:passing'), sample('balance', 'futbol:balance')]
    for (const seed of [0, 1, 12, 'practice']) {
      const result = generateRandomPractice(library, { context, seed })
      expect(result.skills.sort()).toEqual(['futbol:balance', 'futbol:ball-control', 'futbol:passing'])
    }
  })

  it('uses as many compatible focus drills as will fit and marks their final occurrence IDs', () => {
    const focusSkills = ['futbol:balance']
    const focused = [sample('steady-cooldown', focusSkills[0]), sample('steady', focusSkills[0])]
    const blocked = sample('partner', focusSkills[0], { participants: { min: 2, roles: [] } })
    const library = [...focused, blocked, sample('ball'), sample('passing', 'futbol:passing')]
    for (const seed of [0, 1, 42]) {
      const result = generateRandomPractice(library, { context, focusSkills, seed })
      expect(result.assignment.title).toBe('Balance mix')
      const drills = result.assignment.drills
      expect(drills).toHaveLength(3)
      expect(drills.map(drill => drill.title)).not.toContain(blocked.title)
      expect(drills.at(-1).title).toBe(focused[0].title)
      const requested = drills.filter(drill => focused.some(source => source.title === drill.title))
      expect(result.focusDrillIds).toEqual(requested.map(drill => drill.id))
      expect(result.focusDrillIds).toHaveLength(2)
      const single = generateRandomPractice(library, { context, focusSkills, seed, count: 1 })
      expect(single.focusDrillIds).toEqual([single.assignment.drills[0].id])
    }
  })

  it('keeps the previous mixed-practice identity and distinguishes the same lineup with a different focus', () => {
    const sole = sample('sole')
    sole.metadata.tags.push('futbol:agility')
    const mix = (focusSkills = []) => generateRandomPractice([sole], { context, seed: 'same', now: 1000, focusSkills })
    const balanced = mix(), control = mix(['futbol:control']), agility = mix(['futbol:agility'])
    expect(balanced.assignment.id).toBe('mix-i4f0o9')
    expect(balanced.focusDrillIds).toEqual([])
    expect(control.assignment.title).toBe('Ball control mix')
    expect(control).toEqual(mix(['futbol:ball-control']))
    expect(new Set([balanced.assignment.id, control.assignment.id, agility.assignment.id]).size).toBe(3)
  })

  it('distinguishes a missing focus from a changeable setup or demonstration filter', () => {
    const tag = 'futbol:passing'
    const pass = sample('pass', tag)
    const control = sample('passing-in-title-only')
    const goal = sample('goal', tag, { equipment: ['goal'] })
    goal.media = { id: 'demo', status: 'approved', path: '/media/demo' }
    const unmeasured = sample('unmeasured', tag)
    delete unmeasured.metadata.requirements.space
    const mix = (drills, options = {}) => generateRandomPractice([control, ...drills], { context, seed: 'focus', focusSkills: [tag], ...options })
    const mismatch = reason => expect.objectContaining({ code: 'no-focus-match', reason, message: expect.stringContaining('passing') })
    expect(() => mix([{ ...pass, mode: 'watch' }])).toThrow(mismatch('no-drills'))
    expect(() => mix([goal])).toThrow(mismatch('setup'))
    expect(() => mix([pass], { videoOnly: true })).toThrow(mismatch('video'))
    expect(() => mix([goal, pass], { videoOnly: true })).toThrow(mismatch('video'))
    expect(mix([pass]).focusDrillIds).toHaveLength(1)
    expect(() => mix([unmeasured])).toThrow(mismatch('unlisted-space'))
    expect(mix([unmeasured], { allowUnknownSpace: true }).uncheckedSpaceIds).toHaveLength(1)
    expect(mix([goal], { context: { ...context, equipment: ['goal'] } }).focusDrillIds).toHaveLength(1)
  })

  it.each([
    [{ equipment: ['ball', 'wall'] }, 'have a wall', { equipment: ['ball', 'cones', 'wall'] }],
    [{ space: { lengthM: 12, widthM: 8 } }, 'have 12 × 8 m of clear space', { space: { lengthM: 12, widthM: 12 } }],
    [{ settings: ['indoor'] }, 'train indoors', { setting: 'indoor' }],
    [{ participants: { min: 2, max: 2, roles: [] } }, 'train with a partner', { participants: { count: 2, roles: [] } }],
  ])('names a setup change that unlocks the actual drill', (requirements, change, fix) => {
    const drill = sample('pass', 'futbol:passing', requirements)
    const mix = current => generateRandomPractice([drill], { context: current, focusSkills: ['futbol:passing'] })
    expect(() => mix(context)).toThrow(expect.objectContaining({
      code: 'no-focus-match', reason: 'setup', message: `One passing drill fits if you ${change}.`,
    }))
    expect(mix({ ...context, ...fix }).focusDrillIds).toHaveLength(1)
  })

  it('mentions both blockers when a written drill also needs setup changes', () => {
    const drill = sample('wall-pass', 'futbol:passing', { equipment: ['ball', 'wall'] })
    const mix = (current, videoOnly) => generateRandomPractice([drill], { context: current, videoOnly, focusSkills: ['futbol:passing'] })
    expect(() => mix(context, true)).toThrow(expect.objectContaining({
      reason: 'setup', message: 'One passing drill fits if you turn off the demonstration filter and have a wall.',
    }))
    expect(() => mix(context, false)).toThrow(expect.objectContaining({ reason: 'setup' }))
    expect(mix({ ...context, equipment: ['ball', 'wall'] }, false).focusDrillIds).toHaveLength(1)
  })

  it('only suggests settings the player can select, preferring the closest realistic match', () => {
    const tag = 'futbol:passing'
    const unavailable = [
      sample('three', tag, { participants: { min: 3, roles: [] } }),
      sample('role', tag, { participants: { min: 2, roles: ['keeper'] } }),
    ]
    const mix = candidates => generateRandomPractice(candidates, { context, focusSkills: [tag] })
    expect(() => mix(unavailable)).toThrow(expect.objectContaining({ reason: 'unavailable-setup' }))
    const wall = sample('wall', tag, { equipment: ['wall'] })
    const severalChanges = sample('indoor-wall', tag, { equipment: ['wall'], settings: ['indoor'] })
    expect(() => mix([...unavailable, severalChanges, wall])).toThrow('One passing drill fits if you have a wall.')
  })

  it.each(['shooting', 'dribbling', 'passing'])('offers a playable %s mix before a player has specified their space', skill => {
    const result = suggestPractice(standardDrills(), { focusSkills: [`futbol:${skill}`], seed: 'skill-first' })
    expect(result.focusDrillIds.length).toBeGreaterThan(0)
    expect(result.assignment.drills.every(drill => !drillFeasibility(drill, result.context).issues.length)).toBe(true)
  })

  it('keeps a player-selected footprint and offers exact, usable setup changes', () => {
    const drill = sample('shoot', 'futbol:shooting', { equipment: ['ball', 'goal'], space: { lengthM: 12, widthM: 8 } })
    const preferences = { focusSkills: ['futbol:shooting'], seed: 'tight-space' }
    let failure
    try { suggestPractice([drill], { ...preferences, context: DEFAULT_RANDOM_CONTEXT }) } catch (error) { failure = error }
    expect(failure.code).toBe('no-focus-match')
    const [choice] = failure.alternatives
    expect(choice.context.space).toEqual({ lengthM: 12, widthM: 8 })
    expect(choice.context.equipment).toContain('goal')
    expect(choice.label).toContain('12 × 8 m')
    expect(suggestPractice([drill], { ...preferences, context: choice.context }).assignment.drills[0].title).toBe(drill.title)
  })

  it('offers a full outdoor rectangle from a matching drill even beyond the starter space presets', () => {
    const shot = sample('long-shot', 'futbol:shooting', { settings: ['outdoor'], space: { lengthM: 15, widthM: 25 }, equipment: ['ball', 'markers'] })
    const pass = sample('short-pass', 'futbol:passing', { space: { lengthM: 8, widthM: 6 } })
    const options = { focusSkills: ['futbol:shooting'], context: { ...DEFAULT_RANDOM_CONTEXT, setting: 'indoor' } }
    let failure
    try { suggestPractice([shot, pass], options) } catch (error) { failure = error }
    expect(failure.alternatives).toHaveLength(1)
    const [choice] = failure.alternatives
    expect(choice.context).toMatchObject({ setting: 'outdoor', space: { lengthM: 25, widthM: 15 }, equipment: ['ball', 'cones', 'markers'] })
    expect(suggestPractice([shot, pass], { ...options, context: choice.context }).focusDrillIds).toHaveLength(1)
  })

  it('offers physical setup changes without silently turning off video or accepting an unknown space', () => {
    const drill = sample('pass', 'futbol:passing')
    const preferences = { focusSkills: ['futbol:passing'], seed: 'filters' }
    expect(() => suggestPractice([drill], { ...preferences, videoOnly: true })).toThrow(expect.objectContaining({ reason: 'video' }))
    const wall = { ...sample('wall', 'futbol:passing', { equipment: ['ball', 'wall'] }), media: { id: 'wall-video', status: 'approved', path: '/media/wall-video' } }
    const withVideo = suggestPractice([drill, wall], { ...preferences, videoOnly: true })
    expect(withVideo.assignment.drills.map(item => item.title)).toEqual([wall.title])
    expect(withVideo.context.equipment).toContain('wall')
    delete drill.metadata.requirements.space
    expect(() => suggestPractice([drill], preferences)).toThrow(expect.objectContaining({ reason: 'unlisted-space' }))
  })

  it('only offers a one-drill shuffle when another first pick is possible', () => {
    const a = sample('p1', 'futbol:passing'), b = sample('p2', 'futbol:passing')
    const extras = [sample('balance', 'futbol:balance'), sample('control')]
    const mix = library => generateRandomPractice(library, { context, count: 1, focusSkills: ['futbol:passing'] })
    expect(mix([a, ...extras])).toMatchObject({ eligibleCount: 3, canShuffle: false })
    expect(mix([a, b, ...extras]).canShuffle).toBe(true)
  })

  it('honestly names a ball-only setup as movement when no ball skills fit', () => {
    const ballOnly = { ...DEFAULT_RANDOM_CONTEXT, equipment: ['ball'] }
    const result = generateRandomPractice(standardDrills(), { context: ballOnly, seed: 2 })
    expect(result.assignment.title).toBe('Quick movement practice')
    expect(result.explanation).toContain('Movement and coordination')
    expect(result.context.equipment).toEqual(['ball'])
    expect(result.assignment.drills.every(d => drillFeasibility(d, ballOnly).eligible)).toBe(true)
    result.context.equipment.push('goal')
    expect(DEFAULT_RANDOM_CONTEXT.equipment).toEqual(['ball', 'cones'])
  })

  it('makes the explicit ball-and-cones default a soccer mix with a ball skill', () => {
    for (const seed of Array.from({ length: 12 }, (_, index) => index)) {
      const result = generateRandomPractice(standardDrills(), { context: DEFAULT_RANDOM_CONTEXT, seed })
      expect(result.assignment.title).toBe('Your soccer mix')
      expect(result.assignment.drills).toHaveLength(3)
      expect(result.assignment.drills.every(drill => drillFeasibility(drill, DEFAULT_RANDOM_CONTEXT).eligible)).toBe(true)
      expect(result.warnings).toEqual([])
      expect(result.uncheckedSpaceIds).toEqual([])
    }
  })

  it('only waives unknown space with explicit consent, preserving every other constraint', () => {
    const unmeasured = sample('unmeasured')
    delete unmeasured.metadata.requirements.space
    const needsWall = structuredClone(unmeasured)
    needsWall.id = 'wall'; needsWall.media.id = 'wall-video'; needsWall.metadata.requirements.equipment.push('wall')
    const tooLarge = sample('too-large', 'futbol:passing', { space: { lengthM: 30, widthM: 30 } })
    const unknownGear = structuredClone(unmeasured)
    unknownGear.id = 'unknown-gear'; unknownGear.media.id = 'unknown-gear-video'; delete unknownGear.metadata.requirements.equipment
    const indoors = structuredClone(unmeasured)
    indoors.id = 'indoors'; indoors.media.id = 'indoor-video'; indoors.metadata.requirements.settings = ['indoor']
    const partner = structuredClone(unmeasured)
    partner.id = 'partner'; partner.media.id = 'partner-video'; partner.metadata.requirements.participants = { min: 2, roles: [] }
    const library = [unmeasured, needsWall, tooLarge, unknownGear, indoors, partner]
    expect(() => generateRandomPractice(library, { context, seed: 1 })).toThrow('unlisted space needs')
    const result = generateRandomPractice(library, { context, seed: 1, allowUnknownSpace: true })
    expect(result.assignment.drills.map(d => d.title)).toEqual([unmeasured.title])
    expect(result.uncheckedSpaceIds).toEqual([result.assignment.drills[0].id])
    expect(result.warnings[0]).toContain('space requirements are not recorded')
    expect(result.explanation).not.toContain('All match')
    expect(result.assignment.drills[0].metadata.requirements).not.toHaveProperty('space')
    expect(() => generateRandomPractice(library, { context, allowUnknownSpace: 'yes' })).toThrow('check unmeasured space')
  })

  it('includes personal drills only when their setup metadata matches all chosen conditions', () => {
    const fields = { title: 'My touches', instructions: 'Keep the ball close.', equipment: ['ball'], setting: 'either', participants: 1, space: { lengthM: 4, widthM: 3 } }
    const known = createCustomDrill(fields, { id: 'custom-known' })
    const unknown = createCustomDrill({ title: 'My other drill', instructions: 'Practice.' }, { id: 'custom-unknown' })
    expect(generateRandomPractice([known, unknown], { context, seed: 3 }).assignment.drills.map(d => d.title)).toEqual(['My touches'])
    expect(() => generateRandomPractice([unknown], { context, seed: 3 })).toThrow('No drills fit')
  })

  it('validates proposal limits and leaves fewer-than-requested proposals honest', () => {
    expect(() => generateRandomPractice([], { context })).toThrow('No drills fit')
    for (const count of [0, 11, 1.5]) expect(() => generateRandomPractice([sample('a')], { context, count })).toThrow('between 1 and 10')
    expect(() => generateRandomPractice([sample('a')], { context, seed: Infinity })).toThrow('valid shuffle seed')
    expect(() => generateRandomPractice([sample('a')], { context, videoOnly: 'yes' })).toThrow('whether demonstrations')
  })

  it('gives changed recipes their own identity even when the shuffle seed is unchanged', () => {
    const library = [sample('a'), sample('b', 'futbol:passing')]
    const first = generateRandomPractice(library, { context, seed: 'same', count: 1 })
    const longer = generateRandomPractice(library, { context, seed: 'same', count: 2 })
    const indoors = generateRandomPractice(library, { context: { ...context, setting: 'indoor' }, seed: 'same', count: 1 })
    expect(new Set([first.assignment.id, longer.assignment.id, indoors.assignment.id]).size).toBe(3)
  })
})

describe('swapping a single drill from a suggested mix', () => {
  const timed = (id, seconds, tag) => ({
    ...sample(id, tag), mode: 'time', durationSec: seconds, sets: 2, side: 'each', restSec: 15,
  })
  const video = drill => ({ ...drill, media: { id: drill.id, status: 'approved', path: '/media/' + drill.id } })

  it('preserves the other two occurrences, applies the library prescription, and can restore the original mix', () => {
    const library = [timed('alpha', 10), timed('bravo', 20), timed('charlie', 30), timed('delta', 40), timed('echo', 50)]
    const original = generateRandomPractice(library, { context, seed: 'tuesday', count: 3 })
    const before = structuredClone(original.assignment)
    const options = mixReplacementOptions(original, 1)
    expect(options).toHaveLength(2)
    const edited = replaceMixDrill(original, 1, options[0])
    expect(original.assignment).toEqual(before)
    expect(edited.assignment.id).not.toEqual(before.id)
    expect(edited.assignment.drills[0]).toEqual(before.drills[0])
    expect(edited.assignment.drills[2]).toEqual(before.drills[2])
    const changed = edited.assignment.drills[1]
    expect(changed).toEqual({ ...options[0], id: changed.id })
    expect(createSession(edited.assignment, { id: 'edited', now: 10 }).rows.filter(row => row.drillId === changed.id)).toHaveLength(4)
    const timeDifference = (changed.durationSec - before.drills[1].durationSec) * 4
    expect(practiceDuration(edited.assignment).workSeconds).toBe(practiceDuration(before).workSeconds + timeDifference)
    const storage = new Map()
    const saved = { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) }
    const firstSave = savePractice(saved, 'practices', null, before)
    savePractice(saved, 'practices', firstSave.source, edited.assignment)
    expect(readSavedPractices(saved.getItem('practices'))).toEqual([edited.assignment, before])
    expect(replaceMixDrill(original, 1, options[0]).assignment).toEqual(edited.assignment)
    const previous = mixReplacementOptions(edited, 1).find(drill => drill.title === before.drills[1].title)
    expect(replaceMixDrill(edited, 1, previous).assignment).toEqual(before)
  })

  it('keeps edits across slots and produces the same saved identity regardless of edit order', () => {
    const library = ['a','b','c','d','e'].map(id => sample(id))
    const mix = generateRandomPractice(library, { context, seed: 7 })
    const [a,b] = mixReplacementOptions(mix, 0)
    const leftFirst = replaceMixDrill(replaceMixDrill(mix, 0, a), 2, b)
    const rightFirst = replaceMixDrill(replaceMixDrill(mix, 2, b), 0, a)
    expect(leftFirst.assignment).toEqual(rightFirst.assignment)
    expect(leftFirst.assignment.drills.map(drill => drill.title)).toEqual([a.title, mix.assignment.drills[1].title, b.title])
  })

  it('can shuffle back to the generated mix after choosing a different single drill', () => {
    const ball = sample('control'), movement = sample('balance', 'futbol:balance')
    const original = generateRandomPractice([ball, movement], { context, seed: 0, count: 1 })
    expect(original.canShuffle).toBe(false)
    const edited = replaceMixDrill(original, 0, movement)
    expect(edited.canShuffle).toBe(true)
    expect(edited.assignment.title).toBe('Quick movement practice')
    expect(replaceMixDrill(edited, 0, ball)).toEqual(original)
  })

  it('offers only spare, playable and feasible video drills that preserve the selected focus', () => {
    const focus = 'futbol:ball-control'
    const library = ['a', 'b', 'c', 'd'].map(id => video(sample(id, focus)))
    const blocked = [
      video(sample('balance', 'futbol:balance')), sample('no-video'), video({ ...sample('review'), mode: 'watch' }),
      video(sample('wall', focus, { equipment: ['wall'] })), { ...library[0], id: 'same-content' },
    ]
    const mix = generateRandomPractice([...library, ...blocked], { context, focusSkills: [focus], videoOnly: true, seed: 9 })
    const choices = mixReplacementOptions(mix, 0)
    expect(choices).toHaveLength(1)
    expect(library.map(drill => drill.title)).toContain(choices[0].title)
    const after = replaceMixDrill(mix, 0, choices[0])
    expect(after.focusDrillIds).toEqual(after.assignment.drills.map(drill => drill.id))
    expect(after.assignment.title).toBe('Ball control mix')
    expect(() => replaceMixDrill(mix, 0, blocked[0])).toThrow()
    expect(() => replaceMixDrill(mix, 0, mix.assignment.drills[0])).toThrow()
    expect(() => replaceMixDrill(mix, -1, choices[0])).toThrow()
  })

  it.each([0, 2])('keeps the lineup ordered and updates space warnings after a cooldown swap (seed %i)', seed => {
    const unknown = sample('unknown-cooldown')
    delete unknown.metadata.requirements.space
    const library = [sample('easy-warmup'), sample('middle'), sample('finish-cooldown'), unknown]
    const mix = generateRandomPractice(library, { context, count: 3, allowUnknownSpace: true, seed })
    const leftOut = library.find(drill => !mix.assignment.drills.some(item => item.title === drill.title))
    const at = mix.assignment.drills.findIndex(drill => drill.title.includes('cooldown'))
    // Both cooldowns are interchangeable at the end, once the regular work is done.
    expect(leftOut.id).toMatch(/cooldown$/)
    expect(mixReplacementOptions(mix, 0)).toEqual([])
    const after = replaceMixDrill(mix, at, leftOut)
    expect(after.warnings.length).toBe(Number(leftOut.id === unknown.id))
    expect(after.uncheckedSpaceIds).toEqual(leftOut.id === unknown.id ? [after.assignment.drills[at].id] : [])
  })
})
