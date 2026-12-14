import { launchCoach } from '../lib/field-voice.js'
import { lastPracticeActual } from '../domain/player-history.js'
import { homeContinuation, isUnfinishedSession } from '../domain/practice-continuation.js'
import AssignmentsView from '../assignments/AssignmentsView.jsx'
import PracticeReview from './PracticeReview.jsx'
import PracticeShare from './PracticeShare.jsx'
import PracticeImport from './PracticeImport.jsx'
import { readPracticeCode } from '../domain/practice-code.js'
import { practiceKey } from '../domain/practice-favorites.js'
import { initialDrillBrowse, isActiveStandaloneDrill, isDrillSelected, toggleDrillSelection, draftMatchesPractice } from '../domain/drill-selection.js'
import { useEffect, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import DrillDemonstration from './DrillDemonstration.jsx'
import MyPracticesView from '../views/MyPracticesView.jsx'
import PracticeFinder from './PracticeFinder.jsx'
import RandomPracticeView from '../views/RandomPracticeView.jsx'
import OwnDrillView, { initialOwnDrill } from '../views/OwnDrillView.jsx'
import {
  createCustomDrill,
  customDrillFields,
  readCustomDrills,
  saveCustomDrill,
  removeCustomDrill
} from '../domain/custom-drills.js'
import { SKILL_REGISTRY } from '../domain/metadata.js'
import { APP_CONFIG } from '../config.js'
import { transitionView } from '../lib/motion.js'
import { ROUTES, useSharedPracticeToken } from '../lib/routes.js'
import { selectCurrentAssignment } from '../domain/index.js'
import { parseProgressExport } from '../storage/index.js'
import useDrillBrowser from '../controllers/useDrillBrowser.js'
import useTrainingController from '../controllers/useTrainingController.js'
import TrainingShell from '../components/TrainingShell.jsx'
import Dialog from '../components/Dialog.jsx'
import Icon from './Icon.jsx'
import DrillPreview from './DrillPreview.jsx'
import { countLabel, Button, EmptyState, LoadingState, Notice, isVideoReview, isSelfPacedPractice } from '../components/ui.jsx'
import BuildPracticeView from '../views/BuildPracticeView.jsx'
import {
  createPractice,
  findSavedMix,
  reusableDrills,
  readSavedPractices,
  savePractice,
  saveSuggestedMix,
  removeSavedPractice
} from '../domain/practice-builder.js'
import TodayView from '../views/TodayView.jsx'
import PracticeView from '../views/PracticeView.jsx'
import CoachView from '../views/CoachView.jsx'
import MeView from '../views/MeView.jsx'
import HistoryView from '../views/HistoryView.jsx'
import { standardDrills } from '../domain/standard-workouts.js'
import { AssignmentDetail, SessionDetail } from '../views/HistoryDetails.jsx'

export default function TrainingExperience(props) {
  return props.controller ? <TrainingExperienceView {...props} /> : <ManagedTrainingExperience {...props} />
}

function ManagedTrainingExperience(props) {
  const controller = useTrainingController({
    databaseName: props.databaseName || 'quicktrack-training',
    suspended: props.suspended
  })
  return <TrainingExperienceView {...props} controller={controller} />
}

function TrainingExperienceView({
  route,
  catalog,
  sample = false,
  localPreview = false,
  suspended = false,
  accessPanel,
  onMediaError,
  onRenewAccess,
  onLogout,
  accessNotice,
  accessPending = false,
  controller,
  databaseName = APP_CONFIG.storageDatabase
}) {
  const currentAssignment = selectCurrentAssignment(catalog)
  const isCurrent = (assignment) =>
    assignment.id === currentAssignment.id && assignment.revision === currentAssignment.revision
  const { active, view, progress, ready, error, readOnly, saving, saveFailed } = controller
  const continueSession = useMemo(() => homeContinuation(active, progress.sessions), [active, progress.sessions])
  const [dialog, setDialog] = useState(null)
  const [recentFinish, setFinished] = useState(null)
  const receiptId = route === 'practice' && !active && typeof window !== 'undefined' && window.history.state?.finishedDrill
  const finished = recentFinish || (receiptId ? progress.sessions.find(item => item.id === receiptId && item.origin === 'single-drill') : null)
  const [finishingSession, setFinishingSession] = useState(null)
  const [actualDraft, setActualDraft] = useState(null)
  const currentRow = view?.currentRow
  const inputKey = JSON.stringify([active?.id, currentRow?.id, view?.phase])
  const suggestedActual = view?.phase === 'review'
    ? Math.floor(Math.max(currentRow?.actual || 0, Math.min(currentRow?.target || 0, view.elapsedSec)))
    : currentRow?.actual ?? (currentRow?.mode === 'reps' ? currentRow.target : 0)
  const actual = view?.observedExpiry ? currentRow.target
    : actualDraft?.key === inputKey ? actualDraft.value : suggestedActual
  const [removalPending, setRemovalPending] = useState(false)
  const [removalError, setRemovalError] = useState('')
  const [message, setMessage] = useState('')
  const [gallery, setGallery] = useState('loading')
  const importInput = useRef(null)
  const [browseState, setBrowseState] = useState({ section: 'drills', ...initialDrillBrowse })
  const drillBrowser = useDrillBrowser(databaseName, route === 'drills')
  const [draft, setDraft] = useState({ id: null, title: '', note: '', drills: [] })
  const draftCreated = useRef(false)
  const [libraryView, setLibraryView] = useState({ tab: null, selected: null, query: '' })
  const [savedLibrary, setSavedLibrary] = useState({ practices: [], source: null, error: null, ready: false })
  const [workspace, updateWorkspace] = useState('library')
  const setWorkspace = (next) => {
    if (route === 'build')
      transitionView(
        () => updateWorkspace(next),
        next === 'library' || (next === 'organizer' && workspace === 'preview') ? 'back' : 'forward'
      )
    else updateWorkspace(next)
  }
  const [workspaceOrigin, setWorkspaceOrigin] = useState({ route: 'today', workspace: 'library' })
  const [previewAssignment, setPreviewAssignment] = useState(null)
  const [starting, setStarting] = useState(false)
  const audioLaunch = useRef(null)
  useEffect(() => () => audioLaunch.current?.dispose(), [])
  const [recordPending, setRecordPending] = useState(false)
  const recording = useRef(false)
  const [ownAdding, setOwnAdding] = useState(false)
  const [ownSwapId, setOwnSwapId] = useState(null)
  const [ownDraft, setOwnDraft] = useState(initialOwnDrill)
  const [ownEditingId, setOwnEditingId] = useState(null)
  const [ownDeletePending, setOwnDeletePending] = useState(false)
  const [ownDeleteError, setOwnDeleteError] = useState('')
  const [customLibrary, setCustomLibrary] = useState({ drills: [], source: null, error: null, ready: false })
  const mediaPlayer = useRef(null)
  const customKey = `${databaseName}:custom-drills-v1`
  const changeDraft = (next) => {
    draftCreated.current = true
    setDraft(next)
    setMessage('')
  }
  const draftSaved = savedLibrary.practices.some((practice) => draftMatchesPractice(draft, practice))
  const libraryKey = `${databaseName}:saved-practices-v1`
  const sharedToken = useSharedPracticeToken()
  const [shared, setShared] = useState(null)
  useEffect(() => {
    let live = true
    setShared(sharedToken === null ? null : { token: sharedToken, loading: true })
    if (sharedToken !== null)
      readPracticeCode(sharedToken, catalog).then(
        (assignment) => {
          if (live) setShared({ token: sharedToken, assignment })
        },
        (failure) => {
          if (live) setShared({ token: sharedToken, error: failure.message })
        }
      )
    return () => {
      live = false
    }
  }, [sharedToken, catalog])
  const library = useMemo(
    () => reusableDrills(catalog, [...standardDrills(), ...customLibrary.drills], savedLibrary.practices),
    [catalog, customLibrary.drills, savedLibrary.practices]
  )
  useEffect(() => {
    try {
      const source = window.localStorage.getItem(libraryKey)
      setSavedLibrary({ source, practices: readSavedPractices(source), error: null, ready: true })
    } catch (failure) {
      setSavedLibrary({ source: null, practices: [], error: failure.message, ready: true })
    }
  }, [libraryKey])
  useEffect(() => {
    try {
      const source = window.localStorage.getItem(customKey)
      setCustomLibrary({ source, drills: readCustomDrills(source), error: null, ready: true })
    } catch (failure) {
      setCustomLibrary({ source: null, drills: [], error: failure.message, ready: true })
    }
  }, [customKey])
  const assignmentFromDraft = () =>
    createPractice(draft.title.trim() || 'My soccer practice', draft.drills, {
      id: draft.id || `practice-${crypto.randomUUID()}`,
      revision: `edition-${crypto.randomUUID()}`,
      note: draft.note
    })
  const share = (assignment, fromReview = false) => setDialog({ type: 'share', fromReview, assignment })
  const useDraft = (action) => {
    try {
      action(assignmentFromDraft())
    } catch (failure) {
      setMessage(failure.message)
    }
  }
  const isSaved = (assignment) => savedLibrary.practices.some((item) => practiceKey(item) === practiceKey(assignment))
  const isStarred = isSaved
  const storePractice = (assignment, { mix = false } = {}) => {
    if (!savedLibrary.ready || savedLibrary.error)
      throw new Error(savedLibrary.error || 'Saved practices are still loading.')
    if (!mix && isSaved(assignment)) return
    let saved
    try {
      saved = mix
        ? saveSuggestedMix(window.localStorage, libraryKey, assignment)
        : savePractice(window.localStorage, libraryKey, savedLibrary.source, assignment)
    } catch (failure) {
      if (mix && failure.name === 'QuotaExceededError')
        throw new Error('This device is out of storage. Free some space and try saving this mix again.')
      if (failure.name === 'QuotaExceededError')
        throw new Error('This device is out of storage. Keep the practice link, then free some space before saving.')
      throw failure
    }
    setSavedLibrary({ ...saved, error: null, ready: true })
  }
  const keepPractice = (assignment, { mix = false } = {}) => {
    try {
      storePractice(assignment, { mix })
      setLibraryView({ tab: 'saved', selected: mix ? null : practiceKey(assignment), query: '' })
      setMessage('')
      return true
    } catch (failure) {
      setMessage(failure.message)
      return false
    }
  }
  const starPractice = (assignment) => {
    try {
      if (!savedLibrary.ready || savedLibrary.error)
        throw new Error(savedLibrary.error || 'Saved practices are still loading.')
      const removing = isSaved(assignment)
      if (removing)
        setSavedLibrary({
          ...removeSavedPractice(window.localStorage, libraryKey, savedLibrary.source, assignment),
          ready: true,
          error: null
        })
      else storePractice(assignment)
      setLibraryView((current) =>
        removing && current.tab !== 'recent' && current.selected === practiceKey(assignment)
          ? { ...current, selected: null }
          : current
      )
      setMessage('')
    } catch (failure) {
      setMessage(failure.message)
    }
  }
  const persistPractice = (assignment) => {
    try {
      storePractice(assignment)
      setLibraryView({ tab: 'saved', selected: practiceKey(assignment), query: '' })
      setDraft({ id: assignment.id, title: assignment.title, note: assignment.note || '', drills: assignment.drills })
      setMessage('')
    } catch (failure) {
      setMessage(failure.message)
    }
  }
  const loadPractice = (assignment) => {
    draftCreated.current = true
    setDraft({
      id: null,
      title: assignment.title,
      note: assignment.note || '',
      drills: structuredClone(assignment.drills)
    })
    setWorkspace('organizer')
    navigate('build')
    setMessage('')
  }
  const adaptPractice = (assignment) =>
    draft.drills.length &&
    !draftSaved &&
    (draft.title !== assignment.title ||
      (draft.note || '') !== (assignment.note || '') ||
      JSON.stringify(draft.drills) !== JSON.stringify(assignment.drills))
      ? setDialog({ type: 'load-practice', assignment })
      : loadPractice(assignment)
  const copyShared = () => adaptPractice(shared.assignment)
  const previewDrill = (drill, index, returnTo = null) =>
    setDialog({ type: 'drill', drill, index, standalone: true, returnTo })
  const watchDrill = (drill, index) => {
    flushSync(() => setDialog({ type: 'video', drill, index }))
    mediaPlayer.current?.play()?.catch(() => {})
  }
  const openWorkspace = (next) => {
    setWorkspaceOrigin({ route, workspace })
    setWorkspace(next)
    navigate('build')
  }
  const openOrganizer = () => {
    if (!draftCreated.current) {
      draftCreated.current = true
      setDraft({
        id: null,
        title: currentAssignment.title,
        note: currentAssignment.note || '',
        drills: structuredClone(currentAssignment.drills)
      })
    }
    openWorkspace('organizer')
  }
  const openOwn = (adding = false) => {
    setOwnAdding(adding)
    setOwnSwapId(adding ? dialog?.swapId || null : null)
    openWorkspace('own')
  }
  const backWorkspace = () => {
    if (workspace === 'own' && ownEditingId) cancelOwnEdit()
    if (workspace === 'preview') {
      setWorkspace('organizer')
      return
    }
    if (workspace === 'organizer') {
      setWorkspace('library')
      navigate('today')
      return
    }
    if (workspace === 'library') {
      navigate('today')
      return
    }
    setWorkspace(workspaceOrigin.workspace)
    navigate(workspaceOrigin.route === 'practice' ? 'today' : workspaceOrigin.route)
  }
  const newPractice = () => {
    if (draft.drills.length && !draftSaved) {
      setDialog({ type: 'new-practice' })
      return
    }
    changeDraft({ id: null, title: '', note: '', drills: [] })
    setWorkspace('organizer')
    navigate('build')
  }
  const previewPractice = () =>
    useDraft((assignment) => {
      setPreviewAssignment(assignment)
      setWorkspace('preview')
      setMessage('')
    })
  const addOwnToPractice = (drill) => {
    changeDraft((current) =>
      ownSwapId
        ? {
            ...current,
            drills: current.drills.map((item) =>
              item.id === ownSwapId ? { ...structuredClone(drill), id: item.id } : item
            )
          }
        : isDrillSelected(current, drill)
          ? current
          : toggleDrillSelection(current, drill)
    )
    setOwnSwapId(null)
    setWorkspace('organizer')
    setDialog(null)
    navigate('build')
  }
  const startSingleDrill = (drill) => {
    if (route === 'drills') drillBrowser.remember(drill.id)
    if (isActiveStandaloneDrill(active, drill)) return resumePractice()
    return begin(
      createPractice(drill.title, [drill], {
        id: `practice-${crypto.randomUUID()}`,
        revision: `edition-${crypto.randomUUID()}`
      }),
      'single-drill'
    )
  }
  const cancelOwnEdit = () => {
    setOwnEditingId(null)
    setOwnDraft(initialOwnDrill)
    setMessage('')
  }
  const loadOwnForEdit = (drill) => {
    if (readOnly || saving || ownDeletePending) return
    try {
      const { tags, ...fields } = customDrillFields(drill)
      const skill = tags.find((tag) => Object.hasOwn(SKILL_REGISTRY, tag)) || ''
      setOwnDraft({ ...initialOwnDrill, ...fields, skill, extraTags: tags.filter((tag) => tag !== skill).join(', ') })
      setOwnEditingId(drill.id)
      setMessage('')
      setDialog(null)
    } catch (failure) {
      setMessage(failure.message)
    }
  }
  const editOwn = (drill) => {
    if (readOnly || saving || ownDeletePending || ownEditingId === drill.id) return
    if (JSON.stringify(ownDraft) !== JSON.stringify(initialOwnDrill)) setDialog({ type: 'edit-own', drill })
    else loadOwnForEdit(drill)
  }
  const deleteOwn = () => {
    if (readOnly || saving || ownDeletePending || !ownEditingId) return
    setOwnDeletePending(true)
    setOwnDeleteError('')
    try {
      const saved = removeCustomDrill(window.localStorage, customKey, customLibrary.source, ownEditingId)
      setCustomLibrary({ ...saved, error: null, ready: true })
      cancelOwnEdit()
      setDialog(null)
      setMessage('Drill removed. Your saved practices and history are unchanged.')
    } catch (failure) {
      setOwnDeleteError(failure.message)
    } finally {
      setOwnDeletePending(false)
    }
  }
  const saveOwn = async (fields, intent) => {
    if (readOnly || saving || ownDeletePending) throw new Error('Please wait until your current work has saved.')
    if (!customLibrary.ready || customLibrary.error)
      throw new Error(customLibrary.error || 'Your drills are still loading.')
    const drill = createCustomDrill(fields, ownEditingId ? { id: ownEditingId } : undefined)
    const saved = saveCustomDrill(window.localStorage, customKey, customLibrary.source, drill)
    setCustomLibrary({ ...saved, error: null, ready: true })
    setOwnDraft(initialOwnDrill)
    setOwnEditingId(null)
    if (intent === 'start') await startSingleDrill(drill)
    else if (intent === 'add') addOwnToPractice(drill)
    else if (intent === 'update') setMessage(`“${drill.title}” updated.`)
    else {
      backWorkspace()
      setMessage(`“${drill.title}” saved to My own drill.`)
    }
  }
  const chooseReplacement = (replacement) => {
    const targetId = dialog.swapId
    changeDraft((current) => ({
      ...current,
      drills: current.drills.map((item) =>
        item.id === targetId ? { ...structuredClone(replacement), id: item.id } : item
      )
    }))
    setDialog(null)
  }

  useEffect(() => {
    setDialog(null)
  }, [route, sharedToken])
  const navigate = (page, keepMessage = false) => {
    if (!keepMessage) setMessage('')
    setDialog(null)
    window.location.hash = ROUTES[page]
  }
  useEffect(() => {
    const lastDrill = route === 'drills' && drillBrowser.row.current
      ? document.getElementById(`library-run-${drillBrowser.row.current}`) : null
    const focusTarget = lastDrill || document.getElementById('training-main')
    focusTarget?.focus({ preventScroll: true })
    window.scrollTo(0, route === 'drills' ? drillBrowser.scroll.current : 0)
  }, [route, workspace, finished?.id, ready])

  const openRunner = () => {
    setFinished(null)
    navigate('practice')
    if (route === 'drills') window.history.replaceState({ ...window.history.state, fromDrillLibrary: true }, '')
  }
  const returnToDrills = (keepMessage = false) => {
    if (window.history.state?.fromDrillLibrary) {
      if (!keepMessage) setMessage('')
      setDialog(null)
      window.history.back()
    } else navigate('drills', keepMessage)
  }
  useEffect(() => {
    setActualDraft(draft => draft?.key === inputKey ? draft : null)
  }, [inputKey])

  const begin = async (assignment, origin = 'personal', coachAssignmentId, withAudio = false) => {
    if (readOnly || starting) return
    setMessage('')
    if (active) {
      setDialog({ type: 'existing' })
      return
    }
    setStarting(true)
    const launch = withAudio ? launchCoach(() => {
      if (audioLaunch.current === launch) audioLaunch.current = null
    }) : null
    try {
      const next = await controller.start(assignment, origin, coachAssignmentId, !!launch)
      if (next?.activeSession) {
        audioLaunch.current = launch && Object.assign(launch, { sessionId: next.activeSession.id })
        openRunner()
      }
    } finally {
      if (launch && audioLaunch.current !== launch) launch.dispose()
      setStarting(false)
    }
  }
  const owner = active ? { sessionId: active.id, rowId: active.currentRowId } : null
  const send = (type, fields) => controller.command(type, fields, owner)
  const finishSession = async (session, sessionView, saveForLater = false, coach = null) => {
    if (!session) return false
    const sessionId = session.id
    setFinishingSession({ session, view: sessionView })
    const next = coach
      ? await controller.command('ADVANCE_HANDS_FREE', coach, { sessionId, rowId: session.currentRowId })
      : await controller.command('FINISH', { saveForLater }, { sessionId })
    const result = next?.sessions.find((item) => item.id === sessionId)
    if (saveForLater && isUnfinishedSession(result) && result.origin !== 'single-drill' && !isVideoReview(result.assignment)) {
      setFinished(null)
      setFinishingSession(null)
      navigate('today')
    } else if (result)
      transitionView(() => {
        if (result.origin === 'single-drill')
          window.history.replaceState({ ...window.history.state, finishedDrill: result.id }, '')
        setFinished(result)
        setFinishingSession(null)
        setDialog(null)
        navigate('practice')
      })
    else setFinishingSession(null)
    return !!result
  }
  const finish = () => finishSession(active, view)
  const advanceCoach = async ({ roundComplete = false } = {}) => {
    if (!active || readOnly || saveFailed || finishingSession || dialog) return false
    const coach = { expectedPhase: active.phase, roundComplete }
    if (active.phase === 'complete' || active.cooldown?.startedAt != null) {
      if (recording.current) return false
      return finishSession(active, view, false, coach)
    }
    return !!(await send('ADVANCE_HANDS_FREE', coach))
  }
  const recordWork = async (type, fields = {}) => {
    if (!active || recording.current) return
    const requestOwner = { sessionId: active.id, rowId: active.currentRowId }
    recording.current = true
    setRecordPending(true)
    try {
      const next = await controller.command(type, fields, requestOwner)
      const recorded = next?.activeSession
      // Explicit logging saves immediately. A coached countdown has a
      // separate, foreground-only completion path through advanceCoach.
      if (
        ['DONE', 'CONFIRM_REVIEW'].includes(type) &&
        recorded?.id === requestOwner.sessionId &&
        recorded.phase === 'complete'
      )
        await finishSession(recorded, { ...view, phase: 'complete' })
    } finally {
      recording.current = false
      setRecordPending(false)
    }
  }
  const primary = () => {
    if (!view || recording.current) return
    if (view.primaryAction.type === 'FINISH') {
      void finish()
      return
    }
    const fields = view.phase === 'review' ? { actual: Number(actual) } : {}
    void recordWork(view.primaryAction.type, fields)
  }
  const removeSession = async (kind, session) => {
    if (!session || readOnly || removalPending) return
    setRemovalPending(true)
    setRemovalError('')
    try {
      const next = await controller[kind](session.id)
      if (!next) {
        setRemovalError('The session could not be removed. Check the storage message and try again.')
        return
      }
      transitionView(() => {
        setDialog(null)
        setFinished(null)
        setFinishingSession(null)
        if (kind === 'discardActive') {
          setMessage(session.origin === 'single-drill' ? 'Drill discarded without saving.' : 'Practice discarded without saving.')
          if (session.origin === 'single-drill') returnToDrills(true)
          else navigate('today', true)
        } else setMessage('Session deleted.')
      })
    } catch (failure) {
      setRemovalError(failure.message)
    } finally {
      setRemovalPending(false)
    }
  }
  const pauseForExit = async () => {
    if (!active) return
    if (view?.phase === 'working') {
      if (view.drill?.mode === 'practice' && !view.practicePaused) await send('PAUSE_PRACTICE')
      else if (view.drill?.mode === 'time') await send('STOP', { expectedPhase: 'working' })
    } else if (view?.phase === 'warmup' && active.warmup.startedAt !== null) await send('PAUSE_WARMUP')
    else if (view?.phase === 'cooldown' && active.cooldown.startedAt !== null) await send('PAUSE_COOLDOWN')
    else if (view?.phase === 'rest' && !active.timer?.paused) await send('PAUSE_REST')
  }
  // The browser Back gesture bypasses the runner's Back button.
  const previousRoute = useRef(route)
  useEffect(() => {
    const leftRunner = previousRoute.current === 'practice' && route !== 'practice'
    previousRoute.current = route
    if (leftRunner && !readOnly && active) void pauseForExit()
  }, [route])
  const requestLeave = async () => {
    if (!active) return
    await pauseForExit()
    setRemovalError('')
    setDialog({ type: 'finish', session: active })
  }
  const resumePausedWork = async () => {
    if (readOnly || !active) return
    await controller.resume(active.id)
  }
  const resumeFromExit = async (close) => {
    await resumePausedWork()
    close()
  }
  const resumePractice = async () => {
    await resumePausedWork()
    setDialog(null)
    openRunner()
  }
  const resumeSaved = async (session) => {
    if (readOnly || starting) return
    if (active) {
      setDialog({ type: 'existing' })
      return
    }
    setStarting(true)
    try {
      const next = await controller.resumePartial(session.id)
      if (next?.activeSession) {
        setFinished(null)
        setDialog(null)
        navigate('practice')
      }
    } finally {
      setStarting(false)
    }
  }
  const openAttempt = async (session, restart = false) => {
    if (readOnly || starting || !session) return
    if (!restart && session.id === active?.id) return resumePractice()
    setStarting(true)
    try {
      const next = restart ? await controller.restartSession(session.id) : await controller.continuePartial(session.id)
      if (next?.activeSession) openRunner()
    } finally {
      setStarting(false)
    }
  }
  const requestDelete = (session) => {
    setRemovalError('')
    setDialog({ type: 'delete-session', session })
  }
  const download = () => {
    try {
      const url = URL.createObjectURL(new Blob([controller.exportData()], { type: 'application/json' }))
      const link = document.createElement('a')
      link.href = url
      link.download = `quicktrack-${sample ? 'sample-' : ''}progress-${new Date().toISOString().slice(0, 10)}.json`
      link.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
      setMessage('Backup exported. It includes session records, not video files.')
    } catch (failure) {
      setMessage(failure.message)
    }
  }
  const readImport = async (event) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    try {
      if (file.size > 10 * 1024 * 1024) throw new Error('This backup is too large. The limit is 10 MiB.')
      setDialog({ type: 'restore', data: parseProgressExport(await file.text()) })
    } catch (failure) {
      setMessage(failure.message)
    }
  }
  const restore = async () => {
    const next = await controller.restore(dialog.data)
    if (next) {
      setDialog(null)
      setMessage('Backup merged. Existing history has been preserved.')
      setFinished(null)
    }
  }
  const visualActive = active || finishingSession?.session
  const visualView = view || finishingSession?.view
  const shown = finished || visualActive
  const standaloneDrill = shown?.origin === 'single-drill'
  const reviewOnly = isVideoReview(shown?.assignment || currentAssignment)
  const selfPaced = isSelfPacedPractice(shown?.assignment || currentAssignment)
  const drill = visualView?.drill || visualActive?.assignment.drills.at(-1)
  const drillRows = visualActive?.rows.filter((row) => row.drillId === drill?.id) || []
  const currentSetIndex = Math.max(
    0,
    drillRows.findIndex((row) => row.id === visualActive?.currentRowId)
  )
  const previousActual = useMemo(() => route === 'practice'
    ? lastPracticeActual(progress.sessions, drill, visualView?.currentRow, visualActive)
    : null, [route, progress.sessions, drill, visualView?.currentRow, visualActive])
  const disabledActual =
    (view?.phase === 'review' || (view?.phase === 'working' && view?.currentRow?.mode === 'reps')) &&
    (actual === '' ||
      !Number.isFinite(Number(actual)) ||
      Number(actual) < 0 ||
      Number(actual) > (view?.phase === 'review' ? 86400 : 10000) ||
      !Number.isInteger(Number(actual)))
  const selectDrill = (drillId) => {
    if (readOnly || recording.current || finishingSession || (disabledActual && view?.currentRow?.mode === 'reps'))
      return
    void recordWork('SELECT_DRILL', { drillId })
  }
  const phaseAnnouncement = route !== 'practice' ? ''
    : controller.handsFreeActive && view?.phase === 'ready' ? `${view.drill.title}. Ready.`
    : controller.handsFreeActive && view?.phase === 'complete' ? 'All sets recorded.'
    : view?.phase === 'cooldown' ? 'All sets recorded. Cooldown is next.' : view?.phase === 'warmup' ? 'Warm-up before the first drill.' : view
    ? `${view.drill?.title || (standaloneDrill ? 'Drill' : 'Practice')}: ${view.phase === 'review' ? (view.observedExpiry ? 'Timer finished. Ready to log this set.' : 'Timer interrupted. Check the seconds you worked.') : view.phase === 'rest' ? (active.timer?.paused ? 'Rest paused.' : 'Rest started.') : view.phase === 'ready' ? (reviewOnly ? 'Ready to review this video.' : standaloneDrill && selfPaced ? 'Ready to start the drill.' : selfPaced ? 'Ready. Start the next drill when you are ready.' : 'Ready. Start the next set when you are ready.') : view.phase === 'complete' ? (reviewOnly ? 'All videos reviewed. Save your review.' : standaloneDrill ? 'Drill complete. Finish to save your work.' : selfPaced ? 'All drills practiced. Finish to save the session.' : 'All sets recorded. Finish to save the session.') : selfPaced ? 'Drill started.' : 'Set started.'}`
    : ''

  if (suspended) return accessPanel
  const practiceFinder = (
    <PracticeFinder
      onMix={() => openWorkspace('random')}
      onBrowse={() => {
        drillBrowser.freshVisit()
        navigate('drills')
      }}
      disabled={readOnly || starting}
    />
  )
  return (
    <div>
      <TrainingShell
        page={route}
        practice={route === 'practice' && !finished}
        builder
        sample={sample}
        localPreview={localPreview}
        sourceUrl={APP_CONFIG.sourceUrl}
        onNavigate={navigate}
        onOrganize={openOrganizer}
      >
        <span className="qt-live-status" role="status" aria-live="polite">
          {phaseAnnouncement}
        </span>
        {accessNotice && (
          <Notice title="Family access" tone="warning">
            {accessNotice}
          </Notice>
        )}
        {error && (
          <Notice
            title={
              readOnly ? 'Practice is read only' : saveFailed ? 'Progress is not saved' : 'Practice needs attention'
            }
            tone="error"
            action={readOnly ? 'Reload' : saveFailed ? 'Retry save' : undefined}
            onAction={readOnly ? () => window.location.reload() : controller.retrySave}
          >
            {error}
            {saveFailed ? ' Your work is still in memory. Retry or export a backup before closing this tab.' : ''}
          </Notice>
        )}
        {message && <Notice title="Training">{message}</Notice>}
        {!ready ? (
          <LoadingState label={sample ? 'Opening local sample progress' : 'Opening local progress'} />
        ) : (
          <>
            {(readOnly || saveFailed) && (
              <p className="qt-save-status">
                {readOnly
                  ? 'Read-only view · no changes will be recorded'
                  : saveFailed
                    ? 'Not saved · export a backup or retry'
                    : saving
                      ? 'Saving on this device…'
                      : sample
                        ? 'Sample progress saved on this device'
                        : 'Progress saved on this device'}
              </p>
            )}
            {(route === 'today' || route === 'assignments') && (
              <>
                <MyPracticesView
                  value={libraryView}
                  onChange={setLibraryView}
                  saved={savedLibrary.practices}
                  history={progress.sessions}
                  activeSession={active}
                  onContinueSession={openAttempt}
                  onStartOverSession={(session) => setDialog({ type: 'restart-session', session })}
                  onStart={begin}
                  onStartDrill={startSingleDrill}
                  onAdapt={adaptPractice}
                  onNew={newPractice}
                  onImport={() => setDialog({ type: 'import-practice' })}
                  onShare={share}
                  onStar={starPractice}
                  onOwnDrill={() => openOwn(false)}
                  onOpenDrill={previewDrill}
                  onWatchDrill={watchDrill}
                  disabled={readOnly || starting}
                  featured={
                    <AssignmentsView
                      embedded
                      alternative={practiceFinder}
                      sessions={progress.sessions}
                      activeSession={active}
                      continueSession={continueSession}
                      onContinueSession={openAttempt}
                      onResume={resumePractice}
                      disabled={readOnly || starting}
                      onStart={(practice, id, withAudio) => begin(practice, 'assigned', id, withAudio)}
                      fallback={
                        <TodayView
                          compact
                          alternative={practiceFinder}
                          onStar={() => starPractice(currentAssignment)}
                          starred={isStarred(currentAssignment)}
                          assignment={currentAssignment}
                          activeSession={active}
                          sample={sample}
                          disabled={readOnly || starting}
                          onStart={readOnly ? undefined : () => begin(currentAssignment, 'featured')}
                          onStartAudio={() => begin(currentAssignment, 'featured', undefined, true)}
                          onResume={resumePractice}
                          onOpenDrill={previewDrill}
                          onWatchDrill={watchDrill}
                        />
                      }
                    />
                  }
                />
                {savedLibrary.error && (
                  <Notice title="Saved practices unavailable" tone="error">
                    {savedLibrary.error}
                  </Notice>
                )}
                {sample && (
                  <details className="qt-state-gallery">
                    <summary>Sample interface states</summary>
                    <p className="qt-fine-print">Visual examples only. These controls do not change your practice.</p>
                    <div className="qt-state-gallery-buttons">
                      {['loading', 'empty', 'offline', 'save error'].map((state) => (
                        <button
                          type="button"
                          key={state}
                          aria-pressed={gallery === state}
                          onClick={() => setGallery(state)}
                        >
                          {state}
                        </button>
                      ))}
                    </div>
                    <div className="qt-state-gallery-content">
                      {gallery === 'loading' ? (
                        <LoadingState />
                      ) : gallery === 'empty' ? (
                        <EmptyState title="No assignment yet">Trainer content will appear when published.</EmptyState>
                      ) : (
                        <Notice
                          title={gallery === 'offline' ? 'Offline example' : 'Save error example'}
                          tone={gallery === 'offline' ? 'warning' : 'error'}
                        >
                          {gallery === 'offline'
                            ? 'The instructions may be available while the video still needs a connection.'
                            : 'Work remains in memory until it can be saved or exported.'}
                        </Notice>
                      )}
                    </div>
                  </details>
                )}
              </>
            )}
            {route === 'drills' && (
              <section className="qt-view pb-workspace pb-workspace--drills">
                <div className="pb-workspace-back">
                  <Button variant="text" icon="back" onClick={() => navigate('today')}>My practices</Button>
                </div>
                <header className="pb-view-heading"><h1>Browse drills</h1></header>
                <BuildPracticeView
                  library={library}
                  history={progress.sessions}
                  activeSession={active}
                  browseState={drillBrowser.browse}
                  onBrowseChange={drillBrowser.changeBrowse}
                  returnOrder={drillBrowser.order.current}
                  onPreview={previewDrill}
                  onStart={startSingleDrill}
                  disabled={readOnly || starting}
                />
              </section>
            )}
            {route === 'build' && (
              <div className={`qt-view pb-workspace pb-workspace--${workspace}`}>
                <div className="pb-workspace-back">
                  <Button variant="text" icon="back" onClick={backWorkspace}>
                    {workspace === 'preview'
                      ? 'Back to builder'
                      : workspace === 'organizer'
                        ? 'My practices'
                        : 'Back'}
                  </Button>
                </div>
                {savedLibrary.error && (
                  <Notice title="Saved practices unavailable" tone="error">
                    {savedLibrary.error}
                  </Notice>
                )}
                {workspace === 'library' && (
                  <MyPracticesView
                    value={libraryView}
                    onChange={setLibraryView}
                    onImport={() => setDialog({ type: 'import-practice' })}
                    onShare={share}
                    onStar={starPractice}
                    saved={savedLibrary.practices}
                    history={progress.sessions}
                    activeSession={active}
                    onContinueSession={openAttempt}
                    onStartOverSession={(session) => setDialog({ type: 'restart-session', session })}
                    onStart={begin}
                    onStartDrill={startSingleDrill}
                    onAdapt={adaptPractice}
                    onNew={newPractice}
                    featured={practiceFinder}
                    onOwnDrill={() => openOwn(false)}
                    onOpenDrill={previewDrill}
                    onWatchDrill={watchDrill}
                    disabled={readOnly || starting}
                  />
                )}
                {workspace === 'organizer' && (
                  <section className="pb-organizer">
                    <header className="pb-view-heading">
                      <h1>Practice builder</h1>
                    </header>
                    <PracticeReview
                      draft={draft}
                      onChange={changeDraft}
                      disabled={readOnly}
                      saved={draftSaved}
                      onNew={() => setDialog({ type: 'new-practice' })}
                      onAdd={() => setDialog({ type: 'pick-drills' })}
                      onSwap={(drill) => setDialog({ type: 'pick-drills', swapId: drill.id })}
                      onPreview={previewDrill}
                      onWatchDrill={watchDrill}
                    />
                    {draft.drills.length > 0 && (
                      <div className="pb-editor-actions">
                        <Button icon="arrow" disabled={readOnly} onClick={previewPractice}>
                          Preview as player
                        </Button>
                        <div className="qt-field-grid">
                          <Button
                            variant="secondary"
                            disabled={readOnly || draftSaved}
                            onClick={() => useDraft(persistPractice)}
                            icon={draftSaved ? 'check' : undefined}
                          >
                            {draftSaved ? 'Saved' : 'Save practice'}
                          </Button>
                          <Button
                            variant="secondary"
                            disabled={readOnly || starting}
                            onClick={() => useDraft(begin)}
                          >
                            Start practice
                          </Button>
                        </div>
                        <Button
                          variant="text"
                          icon="share"
                          disabled={readOnly}
                          onClick={() => useDraft(share)}
                        >
                          Share practice
                        </Button>
                      </div>
                    )}
                  </section>
                )}
                {workspace === 'preview' && previewAssignment && (
                  <>
                    <TodayView
                      assignment={previewAssignment}
                      preview
                      kind="personal"
                      onOpenDrill={previewDrill}
                      onWatchDrill={watchDrill}
                    />
                    <div className="pb-editor-actions">
                      <Button icon="share" onClick={() => share(previewAssignment, true)}>
                        Create practice link
                      </Button>
                      <p className="qt-fine-print">
                        Anyone with the link can open this practice. Your recorded work stays on this device.
                      </p>
                    </div>
                  </>
                )}
                {workspace === 'random' && (
                  <>
                    <header className="pb-view-heading">
                      <h1>Find a practice</h1>
                      <Icon name="shuffle" size={26} />
                    </header>
                    <RandomPracticeView
                      library={library}
                      history={progress.sessions}
                      onStart={(practice) => begin(practice, 'random')}
                      onSave={(practice) => keepPractice(practice, { mix: true })}
                      isSaved={(practice) => Boolean(findSavedMix(savedLibrary.practices, practice))}
                      saveDisabled={!savedLibrary.ready || Boolean(savedLibrary.error) || readOnly || starting}
                      onOpenDrill={previewDrill}
                      onWatchDrill={watchDrill}
                      disabled={readOnly || starting}
                    />
                  </>
                )}
                {workspace === 'own' && (
                  <>
                    <header className="pb-view-heading">
                      <div>
                        <p className="qt-eyebrow">Practice your way</p>
                        <h1>My own drill</h1>
                      </div>
                      <Icon name="pencil" size={26} />
                    </header>
                    <OwnDrillView
                      value={ownDraft}
                      onChange={setOwnDraft}
                      savedDrills={customLibrary.drills}
                      editingId={ownEditingId}
                      onEditSaved={editOwn}
                      onCancelEdit={cancelOwnEdit}
                      onDelete={() => {
                        setOwnDeleteError('')
                        setDialog({ type: 'delete-own' })
                      }}
                      onSubmit={saveOwn}
                      onStartSaved={startSingleDrill}
                      onAddSaved={addOwnToPractice}
                      adding={ownAdding}
                      disabled={readOnly || saving || starting || ownDeletePending || !customLibrary.ready}
                      storageError={customLibrary.error}
                    />
                  </>
                )}
              </div>
            )}
            {route === 'shared' &&
              (shared?.loading || !shared || shared.token !== sharedToken ? (
                <LoadingState label="Opening practice pass" />
              ) : shared.assignment ? (
                <>
                  <Button variant="text" icon="back" onClick={() => navigate('today')}>
                    My practices
                  </Button>
                  <TodayView
                    assignment={shared.assignment}
                    kind="shared"
                    onStartAudio={() => {
                      if (keepPractice(shared.assignment)) void begin(shared.assignment, 'shared', undefined, true)
                    }}
                    activeSession={active}
                    disabled={readOnly || starting}
                    onStart={
                      readOnly
                        ? undefined
                        : () => {
                            if (keepPractice(shared.assignment)) void begin(shared.assignment, 'shared')
                          }
                    }
                    onResume={resumePractice}
                    onBuild={copyShared}
                    onSave={() => keepPractice(shared.assignment)}
                    saved={isSaved(shared.assignment)}
                    onStar={() => starPractice(shared.assignment)}
                    starred={isStarred(shared.assignment)}
                    onOpenDrill={previewDrill}
                    onWatchDrill={watchDrill}
                  />
                </>
              ) : (
                <Notice
                  title="Practice link unavailable"
                  tone="error"
                  action="My practices"
                  onAction={() => navigate('today')}
                >
                  {shared.error || 'Ask for the complete practice link.'}
                </Notice>
              ))}
            {['coach', 'assignments-coach'].includes(route) && (
              <nav className="pb-coach-tabs" aria-label="Coach workspace">
                <a href="#/assignments-coach" aria-current={route === 'assignments-coach' ? 'page' : undefined}>
                  Players
                </a>
                <a href="#/coach" aria-current={route === 'coach' ? 'page' : undefined}>
                  Practice requests
                </a>
              </nav>
            )}
            {route === 'coach' && <CoachView />}
            {route === 'assignments-coach' && (
              <AssignmentsView
                coach={route === 'assignments-coach'}
                practices={catalog.assignments}
                sessions={progress.sessions}
                onStart={(practice, id, withAudio) => begin(practice, 'assigned', id, withAudio)}
              />
            )}
            {route === 'history' && (
              <HistoryView
                onResumeSaved={readOnly || starting ? undefined : resumeSaved}
                sessions={[...(active ? [active] : []), ...progress.sessions]}
                onOpenSession={(session) => setDialog({ type: 'session', session })}
                onResume={resumePractice}
                onExport={download}
                onRestore={readOnly ? undefined : () => importInput.current?.click()}
              />
            )}
            {route === 'me' && (
              <MeView
                databaseName={databaseName}
                onResumeSaved={readOnly || starting ? undefined : resumeSaved}
                sessions={[...(active ? [active] : []), ...progress.sessions.slice().reverse()]}
                onOpenSession={(session) => setDialog({ type: 'session', session })}
                onResume={resumePractice}
                onExport={download}
                onRestore={readOnly ? undefined : () => importInput.current?.click()}
              />
            )}
            {route === 'practice' && (
              <PracticeView
                standaloneDrill={standaloneDrill}
                sessionId={shown?.id}
                finishing={!!finishingSession}
                setHandsFreeSession={controller.setHandsFreeSession}
                onCoachAdvance={advanceCoach}
                audioLaunch={shown?.id === audioLaunch.current?.sessionId ? audioLaunch.current : null}
                onInterruptHandsFree={active && (({ enabling = false } = {}) =>
                  controller.command('INTERRUPT_HANDS_FREE', { enabling }, { sessionId: active.id }))}
                handsFreeAvailable={!!active && !readOnly && !saveFailed && !finishingSession}
                modalOpen={!!dialog}
                previousActual={previousActual}
                cooldown={visualView?.cooldown}
                onStartCooldown={readOnly ? undefined : () => send('START_COOLDOWN')}
                onPauseCooldown={readOnly ? undefined : () => send('PAUSE_COOLDOWN')}
                warmup={visualView?.warmup}
                handledWarmupCue={shown?.handledWarmupCue}
                onPauseWarmup={readOnly ? undefined : () => send('PAUSE_WARMUP')}
                onResumeWarmup={readOnly ? undefined : () => send('RESUME_WARMUP')}
                assignment={shown?.assignment}
                drill={drill}
                drillIndex={
                  visualActive
                    ? Math.max(
                        0,
                        visualActive.assignment.drills.findIndex((item) => item.id === drill?.id)
                      )
                    : 0
                }
                drillCount={visualActive?.assignment.drills.length}
                sessionRows={visualActive?.rows}
                nextDrill={visualView?.nextDrill}
                finalRow={visualView ? visualView.progress.total - visualView.progress.done === 1 : undefined}
                onSelectDrill={
                  readOnly || recordPending || finishingSession || (disabledActual && view?.currentRow?.mode === 'reps')
                    ? undefined
                    : selectDrill
                }
                onReviewDrill={recordPending || finishingSession ? undefined : previewDrill}
                sets={drillRows}
                currentSetIndex={currentSetIndex}
                phase={visualView?.phase}
                observedExpiry={visualView?.observedExpiry}
                recordDestination={visualView?.recordDestination}
                practiceSeconds={visualView?.practiceSeconds || 0}
                practicePaused={visualView?.practicePaused}
                onTogglePracticePause={
                  readOnly ? undefined : () => send(view?.practicePaused ? 'RESUME_PRACTICE' : 'PAUSE_PRACTICE')
                }
                remainingSeconds={visualView?.remainingSec || 0}
                totalSeconds={
                  active?.timer?.target ||
                  active?.assignment.drills.find(
                    (item) => item.id === active.rows.find((row) => row.id === active.timer?.ownerRowId)?.drillId
                  )?.restSec ||
                  0
                }
                restPaused={!!active?.timer?.paused}
                primaryLabel={reviewOnly && view?.phase === 'complete' ? 'Save review' : view?.primaryAction.label}
                onPrimary={readOnly ? undefined : primary}
                onPauseRest={readOnly ? undefined : () => send('PAUSE_REST')}
                onResumeRest={readOnly ? undefined : () => send('RESUME_REST')}
                onAdjustRest={readOnly ? undefined : (deltaSec) => send('ADJUST_REST', { deltaSec })}
                onStop={!readOnly && view?.phase === 'working' ? () => send('STOP', { expectedPhase: 'working' }) : undefined}
                onUndo={!readOnly && !recordPending && view?.canUndo ? () => send('UNDO') : undefined}
                onFinish={!readOnly && active && !recordPending ? requestLeave : undefined}
                onBack={() => {
                  if (standaloneDrill) returnToDrills()
                  else navigate('today')
                  setFinished(null)
                }}
                onRecordStopped={readOnly ? undefined : () => recordWork('DONE')}
                onReviewUnfinished={readOnly ? undefined : () => send('STOP', { expectedPhase: 'review' })}
                actualValue={actual}
                onActualChange={readOnly || recordPending || finishingSession ? undefined : (value, delta) => {
                  if (view?.phase === 'working' && drill?.mode === 'reps' && delta != null) {
                    // Reflect every tap on the button immediately. The same deltas are
                    // serialized with recording, even when IndexedDB is still saving.
                    setActualDraft(draft => {
                      const count = Number(draft?.key === inputKey ? draft.value : suggestedActual)
                      return { key: inputKey, value: Math.min(10000, Math.max(0, count + delta)) }
                    })
                    void send('COUNT_REPS', { delta })
                    return
                  }
                  setActualDraft({ key: inputKey, value })
                  const reps = Number(value)
                  if (view?.phase === 'working' && drill?.mode === 'reps' && value !== '' &&
                      Number.isInteger(reps) && reps >= 0 && reps <= 10000)
                    void send('COUNT_REPS', { actual: reps })
                }}
                onMediaError={onMediaError}
                sample={sample}
                saved={!!finished}
                finishedSession={finished}
                sharing={
                  finished?.coachAssignmentId && !saveFailed ? (
                    <AssignmentsView focusId={finished.coachAssignmentId} sessions={progress.sessions} />
                  ) : null
                }
                onHistory={() => {
                  setFinished(null)
                  navigate('history')
                }}
                complete={finished?.status === 'completed'}
                completedCount={finished?.rows.filter((row) => row.status === 'done').length || 0}
                totalCount={finished?.rows.length || 0}
                saveError={saveFailed ? error : undefined}
                disabled={readOnly || recordPending || disabledActual || !!finishingSession}
              />
            )}
          </>
        )}
        {saveFailed && (
          <Button variant="secondary" icon="download" onClick={download}>
            Export in-memory progress
          </Button>
        )}
        {(onRenewAccess || onLogout) && (
          <div className="qt-access-actions">
            {onRenewAccess && (
              <Button variant="text" disabled={accessPending} onClick={onRenewAccess}>
                Renew family access
              </Button>
            )}
            {onLogout && (
              <Button variant="text" disabled={accessPending} onClick={onLogout}>
                Sign out
              </Button>
            )}
          </div>
        )}
        <input ref={importInput} type="file" accept="application/json,.json" hidden onChange={readImport} />
      </TrainingShell>
      {dialog && (
        <Dialog
          className={
            dialog.type === 'video'
              ? 'qt-video-dialog'
              : dialog.type === 'pick-drills'
                ? 'qt-selection-dialog pb-picker-dialog'
                : ['new-practice', 'load-practice'].includes(dialog.type) || dialog.selection || dialog.fromReview
                  ? 'qt-selection-dialog'
                  : ''
          }
          title={
            dialog.type === 'restart-session'
              ? (dialog.session.origin === 'single-drill' ? 'Start this drill over?' : 'Start this practice over?')
              : dialog.type === 'import-practice'
              ? 'Add a practice'
              : dialog.type === 'delete-own'
                ? 'Delete this drill?'
                : dialog.type === 'edit-own'
                  ? 'Replace your drill draft?'
                  : dialog.type === 'video'
                    ? dialog.drill.title
                    : dialog.type === 'pick-drills'
                      ? dialog.swapId
                        ? 'Swap a drill'
                        : 'Add drills'
                      : dialog.type === 'new-practice'
                        ? 'Clear this practice?'
                        : dialog.type === 'share'
                          ? 'Share this practice'
                          : dialog.type === 'load-practice'
                            ? 'Replace your draft?'
                            : dialog.type === 'assignment'
                              ? dialog.assignment.title
                              : dialog.type === 'session'
                                ? dialog.session.assignment.title
                                : dialog.type === 'drill'
                                  ? dialog.drill.title
                                  : dialog.type === 'delete-session'
                                    ? `Delete “${dialog.session.assignment.title}”?`
                                    : dialog.type === 'finish'
                                      ? (standaloneDrill ? 'Leave drill?' : 'Leave practice?')
                                      : dialog.type === 'restore'
                                        ? 'Restore progress?'
                                        : (active?.origin === 'single-drill' ? 'A drill is already open' : 'A practice is already open')
          }
          onClose={() => setDialog(null)}
          actions={(close) =>
            dialog.type === 'restart-session' ? (
              <>
                <Button icon="play" disabled={readOnly || starting} onClick={() => openAttempt(dialog.session, true)}>Start over</Button>
                <Button variant="secondary" disabled={starting} onClick={close}>Keep my place</Button>
              </>
            ) : dialog.type === 'delete-own' ? (
              <>
                <Button variant="danger" disabled={readOnly || saving || ownDeletePending} onClick={deleteOwn}>
                  Delete drill
                </Button>
                <Button variant="secondary" disabled={ownDeletePending} onClick={close}>
                  Keep drill
                </Button>
              </>
            ) : dialog.type === 'edit-own' ? (
              <>
                <Button disabled={readOnly || saving} onClick={() => loadOwnForEdit(dialog.drill)}>
                  Replace draft
                </Button>
                <Button variant="secondary" onClick={close}>
                  Keep editing
                </Button>
              </>
            ) : dialog.type === 'pick-drills' ? (
              <Button onClick={close}>Done · {countLabel(draft.drills.length, 'drill')} in practice</Button>
            ) : dialog.type === 'drill' && route === 'drills' ? (
              <Button icon="play" disabled={readOnly || starting} onClick={() => startSingleDrill(dialog.drill)}>
                {isActiveStandaloneDrill(active, dialog.drill) ? 'Resume this drill' : 'Start this drill'}
              </Button>
            ) : dialog.type === 'drill' && dialog.returnTo ? (
              <Button variant="secondary" onClick={() => setDialog(dialog.returnTo)}>
                Back to drill choices
              </Button>
            ) : dialog.type === 'new-practice' ? (
              <Button
                onClick={() => {
                  changeDraft({ id: null, title: '', note: '', drills: [] })
                  setWorkspace('organizer')
                  setDialog(null)
                  setMessage('')
                  navigate('build')
                }}
              >
                Clear practice
              </Button>
            ) : dialog.type === 'load-practice' ? (
              <Button onClick={() => loadPractice(dialog.assignment)}>Replace draft</Button>
            ) : dialog.type === 'share' && dialog.fromReview ? (
              <Button variant="secondary" onClick={close}>
                Back to player preview
              </Button>
            ) : dialog.type === 'delete-session' ? (
              <>
                <Button
                  variant="danger"
                  disabled={removalPending || readOnly}
                  onClick={() => removeSession('deleteSession', dialog.session)}
                >
                  Delete session
                </Button>
                <Button variant="secondary" disabled={removalPending} onClick={close}>
                  Keep session
                </Button>
              </>
            ) : dialog.type === 'finish' ? (
              <>
                <Button icon="flag" disabled={removalPending} onClick={() => finishSession(active, view, true)}>
                  {reviewOnly ? 'Save review' : 'Save and leave'}
                </Button>
                <Button
                  variant="danger"
                  disabled={removalPending || readOnly}
                  onClick={() => removeSession('discardActive', dialog.session)}
                >
                  {progress.resumeCheckpoint ? 'Discard resumed work' : 'Discard without saving'}
                </Button>
                <Button variant="secondary" disabled={removalPending} onClick={() => resumeFromExit(close)}>
                  {reviewOnly ? 'Keep reviewing' : standaloneDrill ? 'Resume drill' : 'Resume practice'}
                </Button>
              </>
            ) : dialog.type === 'assignment' ? (
              <Button icon="play" disabled={readOnly} onClick={() => begin(dialog.assignment, 'featured')}>
                {isVideoReview(dialog.assignment) ? 'Review these videos' : 'Practice this assignment'}
              </Button>
            ) : dialog.type === 'existing' ? (
              <Button icon="play" onClick={resumePractice}>
                {active?.origin === 'single-drill' ? 'Resume open drill' : 'Resume open practice'}
              </Button>
            ) : dialog.type === 'restore' ? (
              <>
                <Button disabled={readOnly} onClick={restore}>
                  Merge backup
                </Button>
                <Button variant="secondary" onClick={close}>
                  Cancel
                </Button>
              </>
            ) : undefined
          }
        >
          {dialog.type === 'delete-own' && (
            <>
              <p>
                Remove this drill from My saved drills? Completed sessions and saved practices keep their original copy.
              </p>
              {ownDeleteError && (
                <Notice title="Could not delete drill" tone="error">
                  {ownDeleteError}
                </Notice>
              )}
            </>
          )}
          {dialog.type === 'edit-own' && (
            <p>Open “{dialog.drill.title}” instead? Your current unsaved drill edits will be replaced.</p>
          )}
          {dialog.type === 'video' && (
            <DrillDemonstration
              playerRef={mediaPlayer}
              drill={dialog.drill}
              media={dialog.drill.media}
              title={dialog.drill.title}
              sample={sample}
              autoPlay
              onPlaybackError={onMediaError}
            />
          )}
          {dialog.type === 'pick-drills' && (
            <BuildPracticeView
              browseState={browseState}
              onBrowseChange={setBrowseState}
              draft={draft}
              onChange={changeDraft}
              library={library}
              history={progress.sessions}
              activeSession={active}
              onSelect={dialog.swapId ? chooseReplacement : undefined}
              onCustom={() => openOwn(true)}
              onPreview={(drill, index) => previewDrill(drill, index, { ...dialog })}
              disabled={readOnly}
            />
          )}
          {dialog.type === 'new-practice' && (
            <p>Remove all drills from this draft? Saved practices and history stay available.</p>
          )}
          {dialog.type === 'restart-session' && <p>Your work so far stays in History. “{dialog.session.assignment.title}” will begin again.</p>}
          {dialog.type === 'share' && <PracticeShare catalog={catalog} assignment={dialog.assignment} />}
          {dialog.type === 'import-practice' && (
            <PracticeImport
              catalog={catalog}
              onOpen={(code) => {
                setDialog(null)
                window.location.hash = `#/shared/${code}`
              }}
            />
          )}
          {dialog.type === 'load-practice' && (
            <p>
              Replace your current unsaved draft with a copy of “{dialog.assignment.title}”? Your saved practices and
              history stay available.
            </p>
          )}
          {dialog.type === 'assignment' && (
            <AssignmentDetail assignment={dialog.assignment} current={isCurrent(dialog.assignment)} />
          )}
          {dialog.type === 'session' && (
            <>
              <div className="pb-history-practice-actions">
                {dialog.session.status === 'partial' && (
                  <Button icon="forward" disabled={readOnly || starting} onClick={() => resumeSaved(dialog.session)}>
                    {dialog.session.origin === 'single-drill' ? 'Resume drill' : 'Resume practice'}
                  </Button>
                )}
                <Button variant={dialog.session.status === 'partial' ? 'text' : 'primary'}
                  icon="play" disabled={readOnly || starting} onClick={() => dialog.session.origin === 'single-drill'
                    ? startSingleDrill(dialog.session.assignment.drills[0]) : begin(dialog.session.assignment, 'repeat')}>
                  {dialog.session.origin === 'single-drill' ? 'Do drill again' : 'Practice again'}
                </Button>
                <Button
                  variant="secondary"
                  icon="star"
                  aria-pressed={isStarred(dialog.session.assignment)}
                  disabled={readOnly}
                  onClick={() => starPractice(dialog.session.assignment)}
                >
                  {isStarred(dialog.session.assignment) ? 'Remove from My practices' : dialog.session.origin === 'single-drill' ? 'Save as a practice' : 'Save practice'}
                </Button>
                <Button variant="text" icon="share" onClick={() => share(dialog.session.assignment)}>
                  {dialog.session.origin === 'single-drill' ? 'Share as a practice' : 'Share practice'}
                </Button>
              </div>
              <SessionDetail session={dialog.session} onDelete={readOnly ? undefined : requestDelete} />
            </>
          )}

          {dialog.type === 'drill' && (
            <DrillPreview key={dialog.drill.id} drill={dialog.drill} sample={sample} onPlaybackError={onMediaError} />
          )}
          {dialog.type === 'finish' && (
            <div className="qt-exit-summary">
              <p>{dialog.session?.assignment.title}</p>
              <strong>
                {view?.progress.met || 0}{' '}
                <span>
                  / {view?.progress.total || 0}{' '}
                  {reviewOnly ? 'videos reviewed' : selfPaced ? 'drills practiced' : 'sets complete'}
                </span>
              </strong>
              <p>
                {reviewOnly
                  ? 'Only video review is saved; no athletic work.'
                  : view?.prescriptionMet
                    ? 'All planned work is complete.'
                    : 'Continue later from Home or Recent.'}
              </p>
              {(view?.phase === 'working' &&
                (drill?.mode === 'time' || (drill?.mode === 'practice' && !view?.practicePaused))) ||
              (view?.phase === 'rest' && !active?.timer?.paused) ? (
                <p className="qt-exit-timer">
                  <Icon name="clock" size={14} />
                  Timer is still running.
                </p>
              ) : null}
            </div>
          )}
          {dialog.type === 'delete-session' && (
            <p>Remove this saved session from this device and its history charts? This cannot be undone here.</p>
          )}
          {['finish', 'delete-session'].includes(dialog.type) && removalError && (
            <Notice title="Could not remove session" tone="error">
              {removalError}
            </Notice>
          )}
          {dialog.type === 'existing' && (
            <p>
              {active?.origin === 'single-drill'
                ? 'Resume your drill to finish it or save your progress before starting something else.'
                : 'Resume or finish the existing practice before starting another.'}
            </p>
          )}
          {dialog.type === 'restore' && (
            <>
              <p>
                The backup contains {dialog.data.sessions.length} saved sessions
                {dialog.data.activeSession ? ' and an active practice' : ''}. Existing history will be preserved.
                Conflicting work is refused.
              </p>
              <Button variant="text" icon="download" onClick={download}>
                Export current progress first
              </Button>
            </>
          )}
        </Dialog>
      )}
    </div>
  )
}
