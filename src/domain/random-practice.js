import { validateAssignment } from './content.js'
import { canonicalSkillTags, drillFeasibility, MAX_EQUIPMENT, normalizeTrainingTags, SKILL_REGISTRY, validateTrainingContext } from './metadata.js'
import { rankTrainingDrills } from './recommendations.js'
import { hasDemonstration } from './drill-library.js'
import { drillSelectionKey, skillLabel } from './drill-selection.js'
import { createPractice } from './practice-builder.js'

// A visible starting suggestion for the picker, never an inferred user context.
export const DEFAULT_RANDOM_CONTEXT = Object.freeze({
  setting: 'outdoor', equipment: Object.freeze(['ball', 'cones']),
  participants: Object.freeze({ count: 1, roles: Object.freeze([]) }),
  space: Object.freeze({ lengthM: 6, widthM: 6 }),
})

export const RANDOM_SETUP_CHOICES = Object.freeze({
  settings: Object.freeze(['indoor', 'outdoor']),
  equipment: Object.freeze(['ball', 'cones', 'wall', 'goal', 'ladder']),
  spaces: Object.freeze([3, 6, 12, 20]),
  players: Object.freeze([1, 2]),
})

const ballSkills = new Set(['futbol:ball-control', 'futbol:dribbling', 'futbol:first-touch', 'futbol:passing', 'futbol:shooting', 'futbol:weak-foot', 'futbol:goalkeeping', 'futbol:aerial-control'])
function seedValue(seed) {
  if (!['string', 'number'].includes(typeof seed) || typeof seed === 'number' && !Number.isFinite(seed) || String(seed).length > 256) throw new Error('Choose a valid shuffle seed.')
  return hashText(String(seed))
}
function hashText(text) {
  let value = 2166136261
  for (const character of text) { value ^= character.codePointAt(0); value = Math.imul(value, 16777619) }
  return value >>> 0
}
function seededRandom(seed) {
  let state = seedValue(seed)
  return () => {
    state += 0x6D2B79F5
    let value = state
    value = Math.imul(value ^ value >>> 15, value | 1)
    value ^= value + Math.imul(value ^ value >>> 7, value | 61)
    return ((value ^ value >>> 14) >>> 0) / 4294967296
  }
}
const phase = drill => /-warmup$/.test(drill.id) ? -1 : /-cooldown$/.test(drill.id) ? 1 : 0
const matchesFocus = (drill, focus) => focus.length > 0 && canonicalSkillTags(drill.metadata).some(tag => focus.includes(tag))
const onlyUnknownSpace = issues => issues.length > 0 && issues.every(issue => issue.code === 'unknown-space')

const equipmentNames = { ball: 'a ball', cones: 'cones', wall: 'a wall', goal: 'a goal', ladder: 'a ladder', mat: 'a mat' }
const list = new Intl.ListFormat('en', { type: 'conjunction' })

// A hint must be achievable with the controls the player can actually change.
// Missing requirements and unsupported roles cannot be fixed by checking a box.
function setupChanges(drill, context, videoOnly, allowUnknownSpace) {
  const changes = []
  if (videoOnly && !hasDemonstration(drill)) {
    changes.push({ reason: 'video', text: 'turn off the demonstration filter', label: 'written drills' })
  }
  const { issues } = drillFeasibility(drill, context)
  const requirements = drill.metadata?.requirements
  for (const { code } of issues) {
    switch (code) {
      case 'missing-equipment': {
        const current = normalizeTrainingTags(context.equipment)
        const missing = normalizeTrainingTags(requirements.equipment).filter(item => !current.includes(item))
        if (current.length + missing.length > MAX_EQUIPMENT) return null
        const label = list.format(missing.map(item => Object.hasOwn(equipmentNames, item) ? equipmentNames[item] : item))
        changes.push({ reason: 'setup', text: `have ${label}`, label, setting: { equipment: [...current, ...missing] } })
        break
      }
      case 'insufficient-space': {
        const { lengthM, widthM } = requirements.space
        const space = { lengthM: Math.max(lengthM, widthM), widthM: Math.min(lengthM, widthM) }
        const label = `${space.lengthM} × ${space.widthM} m`
        changes.push({ reason: 'setup', text: `have ${label} of clear space`, label, setting: { space } })
        break
      }
      case 'setting-mismatch': {
        const setting = normalizeTrainingTags(requirements.settings).find(item => RANDOM_SETUP_CHOICES.settings.includes(item))
        if (!setting) return null
        changes.push({ reason: 'setup', text: `train ${setting}s`, label: `an ${setting} space`, setting: { setting } })
        break
      }
      case 'participant-count-mismatch': {
        const { min, max } = requirements.participants
        const count = RANDOM_SETUP_CHOICES.players.find(n => n >= min && (max === undefined || n <= max))
        if (!count) return null
        changes.push({ reason: 'setup', text: count === 1 ? 'train solo' : 'train with a partner',
          label: count === 1 ? 'a solo setup' : 'a partner', setting: { participants: { count, roles: [] } } })
        break
      }
      case 'unknown-space':
        if (!allowUnknownSpace) changes.push({ reason: 'unlisted-space', text: 'check its space and allow drills with unlisted space needs', label: 'drills with unlisted space' })
        break
      default:
        return null
    }
  }
  return changes
}

function setupAlternatives(drills, context, videoOnly, allowUnknownSpace) {
  const choices = []
  const seen = new Set()
  for (const drill of drills) {
    const changes = setupChanges(drill, context, videoOnly, allowUnknownSpace)
    if (!changes?.length) continue
    const next = Object.assign({}, context, ...changes.map(change => change.setting))
    const video = videoOnly && !changes.some(change => change.reason === 'video')
    const unknown = allowUnknownSpace || changes.some(change => change.reason === 'unlisted-space')
    const key = JSON.stringify([next, video, unknown])
    if (seen.has(key)) continue
    seen.add(key)
    choices.push({ context: next, videoOnly: video, allowUnknownSpace: unknown, changes,
      label: `Use ${list.format(changes.map(change => change.label))}` })
  }
  return choices.sort((a, b) => {
    const physicalChanges = option => option.changes.filter(change => change.reason === 'setup').length
    return a.changes.length - b.changes.length || physicalChanges(a) - physicalChanges(b)
      || (a.context.space.lengthM * a.context.space.widthM - b.context.space.lengthM * b.context.space.widthM)
  })
}

function focusMismatch(focus, drills, context, videoOnly, allowUnknownSpace) {
  const label = focus.map(skillLabel).join(' or ').toLowerCase()
  const alternatives = setupAlternatives(drills, context, videoOnly, allowUnknownSpace)
  let reason = 'no-drills', message = `The library has no playable drills tagged for ${label} yet.`
  if (drills.length) {
    const closest = alternatives[0]?.changes
    if (!closest) {
      reason = 'unavailable-setup'
      message = `The ${label} drills need a setup outside the available choices.`
    } else {
      reason = closest.length === 1 ? closest[0].reason : 'setup'
      message = closest.length <= 2
        ? `One ${label} drill fits if you ${list.format(closest.map(change => change.text))}.`
        : `No ${label} drills fit your current setup.`
    }
  }
  return Object.assign(new Error(message), { code: 'no-focus-match', reason, alternatives })
}

// With no limits chosen yet, offer a playable space and equipment list. Once
// the player supplies a setup, changing it always takes an explicit selection.
export function suggestPractice(library, options) {
  if (options.context) return generateRandomPractice(library, options)
  try {
    return generateRandomPractice(library, { ...options, context: DEFAULT_RANDOM_CONTEXT })
  } catch (error) {
    const fitting = error.alternatives?.find(option =>
      option.videoOnly === Boolean(options.videoOnly) && option.allowUnknownSpace === Boolean(options.allowUnknownSpace))
    if (!fitting) throw error
    return generateRandomPractice(library, { ...options, context: fitting.context })
  }
}

/** A disposable proposal from compatible existing drills, not a new stock workout. */
export function generateRandomPractice(library, {
  context, seed = Math.random().toString(36).slice(2), count = 3, videoOnly = false, allowUnknownSpace = false,
  focusSkills = [], history = [], now = Date.now(), id, revision,
} = {}) {
  if (!context || ['setting', 'equipment', 'participants', 'space'].some(key => context[key] === undefined)) throw new Error('Choose a space, equipment, and number of players before mixing a practice.')
  const checkedContext = validateTrainingContext(context)
  if (!Array.isArray(library) || library.length > 10000) throw new Error('The drill library could not be read.')
  if (!Number.isInteger(count) || count < 1 || count > 10) throw new Error('Choose between 1 and 10 drills.')
  if (typeof videoOnly !== 'boolean') throw new Error('Choose whether demonstrations are required.')
  if (typeof allowUnknownSpace !== 'boolean') throw new Error('Choose whether to check unmeasured space yourself.')
  const random = seededRandom(seed)
  const focus = normalizeTrainingTags(focusSkills).filter(tag => Object.hasOwn(SKILL_REGISTRY, tag))
  const seen = new Set(), candidates = [], focusDrills = []
  for (const input of library) {
    const drill = validateAssignment({ id: 'candidate', revision: 'v1', title: 'Candidate', status: 'current', drills: [input] }).drills[0]
    if (drill.mode === 'watch') continue
    if (matchesFocus(drill, focus)) focusDrills.push(drill)
    if (videoOnly && !hasDemonstration(drill)) continue
    const key = drillSelectionKey(drill)
    if (seen.has(key)) continue
    seen.add(key)
    candidates.push({ candidateId: `candidate-${candidates.length}`, drill })
  }
  // Missing metadata is excluded unless the player explicitly accepts checking
  // unmeasured space. That opt-in never waives a known dimension or other need.
  const rankOptions = { now, history, context: checkedContext, focusSkills, strategy: 'balanced', includeIneligible: allowUnknownSpace }
  const permitted = item => item.eligible || allowUnknownSpace && onlyUnknownSpace(item.issues)
  const eligible = rankTrainingDrills(candidates, rankOptions).filter(permitted)
  if (focus.length && !eligible.some(item => item.breakdown.focus > 0)) {
    throw focusMismatch(focus, focusDrills, checkedContext, videoOnly, allowUnknownSpace)
  }
  if (!eligible.length) {
    const unmeasuredOnly = !allowUnknownSpace && candidates.some(({ drill }) => {
      const issues = drillFeasibility(drill, checkedContext).issues
      return onlyUnknownSpace(issues)
    })
    const error = new Error(unmeasuredOnly
      ? 'These drills have unlisted space needs. Include them only if you can check their setup, or choose other drills.'
      : videoOnly
        ? 'No video drills fit this setup. Try adding equipment, allowing written instructions, or changing your space.'
        : 'No drills fit this setup yet. Try changing your equipment or space, or make your own drill.')
    error.alternatives = setupAlternatives(library.filter(drill => drill.mode !== 'watch'), checkedContext, videoOnly, allowUnknownSpace)
    throw error
  }
  const selected = [], excludedIds = []
  let canShuffle = false
  while (selected.length < Math.min(count, eligible.length)) {
    const remaining = rankTrainingDrills(candidates, { ...rankOptions, plannedDrills: selected, excludedIds }).filter(permitted)
    const matches = focus.length ? remaining.filter(item => item.breakdown.focus > 0) : []
    const pool = matches.length ? matches : remaining
    const covered = new Set(selected.flatMap(drill => canonicalSkillTags(drill.metadata)))
    const addsCoverage = pool.filter(item => item.skills.some(skill => !covered.has(skill)))
    const ballOptions = pool.filter(item => item.skills.some(skill => ballSkills.has(skill)))
    // Prefer a new skill when one fits; history still ranks choices within that pool.
    const ranked = !selected.length && ballOptions.length ? ballOptions : addsCoverage.length ? addsCoverage : pool
    if (ranked.length > 1) canShuffle = true
    // Weighted sampling preserves coverage/reinforcement while offering real shuffles.
    const top = ranked[0].score
    const weights = ranked.map(item => Math.exp((item.score - top) / 12))
    let ticket = random() * weights.reduce((sum, value) => sum + value, 0)
    let pick = ranked.length - 1
    for (let index = 0; index < weights.length; index++) {
      ticket -= weights[index]
      if (ticket < 0) { pick = index; break }
    }
    selected.push(ranked[pick].drill); excludedIds.push(ranked[pick].candidateId)
  }
  // Retain sensible placement for explicitly identified preparation/recovery items.
  selected.sort((a, b) => phase(a) - phase(b))
  return makeMixProposal(selected, {
    context: checkedContext, seed: String(seed), focusSkills: focus, requestedCount: count,
    eligibleDrills: eligible.map(item => item.drill), generatorCanShuffle: canShuffle,
    originalId: id, revision,
  })
}

function makeMixProposal(sourceDrills, {
  context, seed, focusSkills, requestedCount, eligibleDrills, generatorCanShuffle,
  originalHash, originalId, revision = 'v1',
}) {
  const skills = [...new Set(sourceDrills.flatMap(drill => canonicalSkillTags(drill.metadata)))]
  const hasBallWork = skills.some(skill => ballSkills.has(skill))
  let title = hasBallWork ? 'Your soccer mix' : 'Quick movement practice'
  if (focusSkills.length === 1) title = `${skillLabel(focusSkills[0])} mix`
  const recipe = [seed, context, sourceDrills]
  if (focusSkills.length) recipe.push([...focusSkills].sort())
  const hash = hashText(JSON.stringify(recipe)).toString(36)
  // Occurrence IDs follow the original slots. Each edited recipe gets a separate
  // saved practice, and swapping back restores the exact original snapshot.
  const slotHash = originalHash ?? hash
  const baseId = originalId ?? `mix-${slotHash}`
  const id = slotHash === hash ? baseId : `mix-${slotHash}-${hash}`
  const drills = sourceDrills.map((drill, index) => ({ ...drill, id: `mix-${slotHash}-${index + 1}` }))
  const uncheckedSpaceIds = drills.filter(drill => drillFeasibility(drill, context).issues.some(issue => issue.code === 'unknown-space')).map(drill => drill.id)
  const warnings = uncheckedSpaceIds.length ? [`Check the space for ${uncheckedSpaceIds.length === 1 ? '1 drill' : `${uncheckedSpaceIds.length} drills`} before starting; their space requirements are not recorded.`] : []
  const assignment = createPractice(title, drills, { id, revision })
  return {
    assignment, context, seed, skills, focusSkills, originalHash: slotHash, originalId: baseId,
    sourceDrills, eligibleDrills, generatorCanShuffle, canShuffle: generatorCanShuffle || hash !== slotHash,
    requestedCount, selectedCount: drills.length, eligibleCount: eligibleDrills.length,
    focusDrillIds: drills.filter(drill => matchesFocus(drill, focusSkills)).map(drill => drill.id),
    warnings, uncheckedSpaceIds,
    explanation: `${drills.length < requestedCount ? `${drills.length} of ${requestedCount} requested drills fit. ` : ''}${uncheckedSpaceIds.length ? 'Your gear fits. Check the space needed before starting.' : hasBallWork ? 'Ball skills for your space and gear.' : 'Movement and coordination for your setup.'}`,
  }
}

export function mixReplacementOptions(proposal, slotIndex) {
  const { sourceDrills, eligibleDrills, assignment, focusSkills, focusDrillIds } = proposal
  if (!Number.isInteger(slotIndex) || !sourceDrills[slotIndex]) throw new Error('Choose a drill in this mix to swap.')
  const inUse = new Set(sourceDrills.map(drillSelectionKey))
  const keepFocus = focusDrillIds.includes(assignment.drills[slotIndex].id)
  const earliestPhase = slotIndex > 0 ? phase(sourceDrills[slotIndex - 1]) : -1
  const latestPhase = slotIndex + 1 < sourceDrills.length ? phase(sourceDrills[slotIndex + 1]) : 1
  return eligibleDrills.filter(drill =>
    !inUse.has(drillSelectionKey(drill)) && phase(drill) >= earliestPhase && phase(drill) <= latestPhase &&
    (!keepFocus || matchesFocus(drill, focusSkills))
  )
}

export function replaceMixDrill(proposal, slotIndex, replacement) {
  const key = drillSelectionKey(replacement)
  const selected = mixReplacementOptions(proposal, slotIndex).find(drill => drillSelectionKey(drill) === key)
  if (!selected) throw new Error('Choose an available replacement for this drill.')
  const lineup = [...proposal.sourceDrills]
  lineup[slotIndex] = selected
  return makeMixProposal(lineup, { ...proposal, revision: proposal.assignment.revision })
}
