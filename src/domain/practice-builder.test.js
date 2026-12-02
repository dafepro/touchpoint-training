import { describe, expect, it } from 'vitest'
import { syntheticCatalog } from '../../fixtures/catalog.js'
import { changePrescription, createPractice, decodePractice, drillLibrary, encodePractice, findSavedMix, MAX_SHARE_LENGTH, practiceLink, readSavedPractices, savePractice, saveSuggestedMix, removeSavedPractice } from './practice-builder.js'
import { rankTrainingDrills } from './recommendations.js'
import { createSession } from './session.js'
import { validateAssignment, validateCatalog } from './content.js'
import { draftMatchesPractice } from './drill-selection.js'

const source = syntheticCatalog.assignments[0]
const practice = () => createPractice('Touch & turn ⚽', structuredClone(source.drills), { id: 'personal-practice', revision: 'edition-1' })

describe('personal practice composition and sharing', () => {
  it('saves a mix alongside existing snapshots and deduplicates an identical lineup from another shuffle', () => {
    let stored = null
    const storage = { getItem: () => stored, setItem: (_, next) => { stored = next } }
    const other = practice()
    savePractice(storage, 'saved', null, other)
    const mix = { ...practice(), id: 'mix-first', title: 'Dribbling mix' }
    saveSuggestedMix(storage, 'saved', mix)
    const same = { ...mix, id: 'mix-second', drills: mix.drills.map((d, i) => ({ ...d, id: `new-${i}` })) }
    const afterFirst = stored
    expect(findSavedMix(readSavedPractices(stored), same)).toEqual(mix)
    expect(saveSuggestedMix(storage, 'saved', same).source).toBe(afterFirst)
    const reordered = { ...same, drills: [...same.drills].reverse() }
    saveSuggestedMix(storage, 'saved', reordered)
    expect(readSavedPractices(stored)).toEqual([reordered, mix, other])
    const changedTarget = { ...mix, drills: mix.drills.map((drill, i) => i ? drill : { ...drill, restSec: 360 }) }
    expect(findSavedMix(readSavedPractices(stored), changedTarget)).toBeUndefined()
    expect(() => saveSuggestedMix(storage, 'saved', changedTarget)).toThrow('different practice')
    expect(readSavedPractices(stored)).toEqual([reordered, mix, other])
  })

  it('round trips Unicode, ordering, prescriptions and metadata without carrying progress', () => {
    const original = practice()
    const token = encodePractice(original)
    expect(decodePractice(token, syntheticCatalog)).toEqual(original)
    expect(token.length).toBeLessThan(MAX_SHARE_LENGTH)
    expect(practiceLink(original, 'https://train.quicktrack.cc/')).toBe(`https://train.quicktrack.cc/#/shared/${token}`)
    expect(atob(token.replaceAll('-', '+').replaceAll('_', '/'))).not.toContain('activeSession')
    expect(() => encodePractice({ ...original, sessions: [] })).toThrow()
  })

  it('preserves an optional parent note through saving, sharing and session snapshots', () => {
    const original = createPractice('Tuesday', source.drills, { id: 'note-practice', revision: 'v1', note: '  Keep each touch close ⚽  ' })
    expect(original.note).toBe('Keep each touch close ⚽')
    expect(decodePractice(encodePractice(original), syntheticCatalog).note).toBe(original.note)
    let stored = null
    const storage = { getItem: () => stored, setItem: (_, next) => { stored = next } }
    savePractice(storage, 'practices', null, original)
    expect(readSavedPractices(stored)[0].note).toBe(original.note)
    const session = createSession(original, { id: 'note-session', now: 1000 })
    original.note = 'Edited later'
    expect(session.assignment.note).toBe('Keep each touch close ⚽')
    expect(draftMatchesPractice({ ...original, note: ' Edited later ' }, original)).toBe(true)
    expect(draftMatchesPractice({ ...original, note: 'Different cue' }, original)).toBe(false)
    const legacy = practice()
    expect(decodePractice(encodePractice(legacy), syntheticCatalog)).toEqual(legacy)
    expect(draftMatchesPractice({ ...legacy, note: '' }, legacy)).toBe(true)
  })

  it('normalizes only bounded printable parent notes without changing supplied content', () => {
    const input = { ...source, note: '  Have fun.  ' }
    expect(validateAssignment(input).note).toBe('Have fun.')
    expect(input.note).toBe('  Have fun.  ')
    const catalog = { ...syntheticCatalog, assignments: [input] }
    expect(validateCatalog(catalog).assignments[0].note).toBe('Have fun.')
    expect(validateAssignment({ ...source, note: '   ' })).not.toHaveProperty('note')
    for (const note of ['x'.repeat(501), 'line\nbreak', 'control\u0000', 1, null]) {
      expect(() => validateAssignment({ ...source, note })).toThrow('500 printable characters')
    }
  })

  it('cannot authorize media just by putting its identity in a link', () => {
    const original = practice()
    original.drills[0].media = { id: 'unpublished-video', status: 'approved', path: '/media/unpublished-video' }
    const decoded = decodePractice(encodePractice(original), syntheticCatalog)
    expect(decoded.drills[0].media).toEqual({ id: 'unpublished-video', status: 'unavailable' })
    expect(() => encodePractice({ ...original, drills: [{ ...original.drills[0], media: { id: 'x', status: 'approved', path: 'https://example.com/video.mp4' } }] })).toThrow()
  })

  it('rejects truncated, unsupported and oversized links', () => {
    for (const token of ['', '%', 'x'.repeat(MAX_SHARE_LENGTH + 1), btoa('{'), Buffer.from(JSON.stringify({ format: 'quicktrack-practice', version: 99, assignment: practice() })).toString('base64url')]) expect(() => decodePractice(token, syntheticCatalog)).toThrow()
  })

  it('does not change source prescriptions or started session snapshots when edited', () => {
    const original = practice()
    const before = structuredClone(source)
    const session = createSession(original, { id: 'test-session', now: 1000 })
    original.drills[0].title = 'Edited after starting'
    expect(session.assignment.drills[0].title).toBe(before.drills[0].title)
    const changed = changePrescription(original.drills[0], { mode: 'time', durationSec: 40, sets: 2 })
    expect(changed.reps).toBeUndefined()
    expect(source).toEqual(before)
    const watch = changePrescription(changed, { mode: 'watch' })
    expect(watch).toMatchObject({ sets: 1, side: 'both', restSec: null })
    expect(watch.durationSec).toBeUndefined()
    expect(() => createPractice('Needs target', [{ ...changed, durationSec: '' }], { id: 'test', revision: 'v1' })).toThrow()
  })

  it('counts drafted physical practice as planned coverage, without inventing completed work', () => {
    const drill = { ...practice().drills[0], metadata: { version: 1, registryVersion: 1, tags: ['futbol:passing'] }, mode: 'reps', reps: 5 }
    const options = { now: 1000, plannedDrills: [drill] }
    const ranked = rankTrainingDrills([drill], options)[0]
    expect(ranked.breakdown.planned).toBeLessThan(0)
    expect(ranked.exposure.performed['futbol:passing']).toBe(0)
    expect(rankTrainingDrills([drill], { ...options, plannedDrills: [{ ...drill, mode: 'watch' }] })[0].breakdown.planned).toBeCloseTo(0)
  })

  it('deduplicates library demonstrations across assignments', () => {
    const library = drillLibrary({ assignments: [source, source] })
    expect(library.length).toBeLessThanOrEqual(source.drills.length)
    library[0].title = 'Changed locally'
    expect(source.drills[0].title).not.toBe('Changed locally')
  })

  it('saves practices separately and refuses stale-tab overwrites or invalid existing data', () => {
    let value = null
    const storage = { getItem: () => value, setItem: (_, next) => { value = next } }
    const first = savePractice(storage, 'practices', null, practice())
    expect(readSavedPractices(value)).toEqual([practice()])
    expect(() => savePractice(storage, 'practices', null, practice())).toThrow('another tab')
    const updated = { ...practice(), title: 'Updated practice', revision: 'edition-2' }
    expect(savePractice(storage, 'practices', first.source, updated).practices).toEqual([updated])
    value = '{invalid'
    expect(() => savePractice(storage, 'practices', value, practice())).toThrow()
    expect(value).toBe('{invalid')
  })
})

it('shares self-paced practice without forcing a numeric target', () => {
  const drill = changePrescription(source.drills[0], { mode: 'practice' })
  expect(drill.reps).toBeUndefined()
  expect(drill.durationSec).toBeUndefined()
  const a = createPractice('Ready practice', [drill], { id: 'ready', revision: 'v1' })
  expect(decodePractice(encodePractice(a), syntheticCatalog)).toEqual(a)
  expect(rankTrainingDrills([drill], { now: 1000, plannedDrills: [drill] })).toHaveLength(1)
})

it('makes received custom drills reusable without collisions or changing their saved targets', async () => {
  const { reusableDrills } = await import('./practice-builder.js')
  const first = { ...practice().drills[0], id: 'drill-1', title: 'Received cone circuit', mode: 'time', sets: 2, durationSec: 600, media: { id: 'custom-cones', status: 'unavailable' } }
  delete first.reps
  const second = { ...first, title: 'Received wall hold', durationSec: 30, media: { id: 'custom-wall', status: 'unavailable' } }
  const stored = [{ drills: [first] }, { drills: [second] }]
  const before = structuredClone(stored)
  const result = reusableDrills({ assignments: [] }, [first], stored)
  expect(result).toHaveLength(2)
  expect(new Set(result.map(drill => drill.id)).size).toBe(2)
  expect(result[0].durationSec).toBe(600)
  result[0].durationSec = 45
  expect(stored).toEqual(before)
})


describe('removing a saved practice',()=>{
  it('removes only the matching saved edition and preserves session snapshots',()=>{
    const original=practice(),session=createSession(original,{id:'history-one',now:1000})
    const history=JSON.stringify(session),rows=new Map(),storage={getItem:key=>rows.get(key)??null,setItem:(key,value)=>rows.set(key,value)}
    rows.set('history',history)
    const saved=savePractice(storage,'saved',null,original)
    const unrelatedEdition={...original,revision:'edition-2'}
    expect(removeSavedPractice(storage,'saved',saved.source,unrelatedEdition).practices).toHaveLength(1)
    const removed=removeSavedPractice(storage,'saved',rows.get('saved'),original)
    expect(removed.practices).toEqual([])
    expect(rows.get('history')).toBe(history)
    expect(session.assignment.title).toBe(original.title)
  })
  it('refuses to overwrite changes made by another tab',()=>{
    const storage={getItem:()=>JSON.stringify({version:1,practices:[]}),setItem:()=>{throw Error('must not write')}}
    expect(()=>removeSavedPractice(storage,'saved',null,practice())).toThrow(/another tab/)
  })
})
