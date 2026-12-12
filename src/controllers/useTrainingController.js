import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createStartedSession, getSessionView, reduceSession } from '../domain/index.js'
import {
  createTrainingRepository,
  emptyProgress,
  exportProgress,
  mergeProgress,
  ProgressConflictError
} from '../storage/index.js'
import { transitionView } from '../lib/motion.js'
import { createObservedClock } from './observed-clock.js'

// One durable controller lives above the routes. Views never own work clocks or writes.
export default function useTrainingController({ databaseName, suspended = false }) {
  const repository = useMemo(() => createTrainingRepository({ name: databaseName }), [databaseName])
  const clock = useMemo(() => createObservedClock(), [])
  const [progress, setProgress] = useState(emptyProgress)
  const current = useRef(progress)
  const queue = useRef(Promise.resolve())
  const canWrite = useRef(false)
  const saveFailure = useRef(null)
  // Voice readiness and user activation belong to this mounted runner only.
  const handsFree = useRef(null)
  const setHandsFreeSession = useCallback((sessionId, drillId) => {
    handsFree.current = sessionId ? { sessionId, drillId, since: clock.now() } : null
  }, [clock])
  const [ready, setReady] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const [readOnly, setReadOnly] = useState(false)
  const [now, setNow] = useState(clock.now)
  const publish = useCallback(
    (next) => {
      const before = current.current.activeSession,
        after = next.activeSession
      const index = (session) =>
        session?.assignment.drills.findIndex(
          (drill) => drill.id === session.rows.find((row) => row.id === session.currentRowId)?.drillId
        )
      const oldIndex = index(before),
        newIndex = index(after)
      current.current = next
      const update = () => {
        setProgress(next)
        setNow(clock.now())
      }
      const leavingWarmup = before?.phase === 'warmup' && after?.phase === 'working'
      if (before?.id === after?.id && oldIndex >= 0 && newIndex >= 0 && (oldIndex !== newIndex || leavingWarmup))
        transitionView(update, newIndex < oldIndex ? 'back' : 'forward', '.qt-drill-card')
      else update()
    },
    [clock]
  )

  const persist = useCallback(
    async (next) => {
      setSaving(true)
      try {
        const saved = await repository.save(next, next.revision)
        publish(saved)
        saveFailure.current = null
        setError(null)
      } catch (failure) {
        // Keep failed writes available for retry/export, but successful UI states
        // are published only after their transaction commits. In particular a
        // visible Pause must survive an immediate reload.
        publish(next)
        saveFailure.current = failure
        setError(failure.message)
        if (failure instanceof ProgressConflictError) {
          canWrite.current = false
          setReadOnly(true)
        }
      } finally {
        setSaving(false)
      }
    },
    [publish, repository]
  )

  const change = useCallback(
    (transform) => {
      const operation = queue.current
        .catch(() => {})
        .then(async () => {
          if (!canWrite.current) return null
          try {
            const next = transform(current.current)
            if (next === current.current) return null
            if (saveFailure.current) publish(next)
            else await persist(next)
            return next
          } catch (failure) {
            setError(failure.message)
            return null
          }
        })
      queue.current = operation
      return operation
    },
    [persist, publish]
  )

  const command = useCallback(
    (type, fields = {}, owner) => {
      const active = current.current.activeSession
      if (!active) return Promise.resolve(null)
      const input = {
        type,
        id: crypto.randomUUID(),
        sessionId: owner?.sessionId || active.id,
        now: clock.now(),
        ...fields
      }
      if (owner && 'rowId' in owner) input.rowId = owner.rowId
      return change((state) => {
        if (!state.activeSession) return state
        const guide = handsFree.current
        if (type === 'TICK' && guide?.sessionId === state.activeSession.id && input.now >= guide.since &&
          !saveFailure.current && document.visibilityState === 'visible' && !document.querySelector('dialog[open]')) {
          const row = state.activeSession.rows.find(item => item.id === state.activeSession.currentRowId)
          if (guide.drillId === row?.drillId) input.handsFreeSince = guide.since
        }
        const session = reduceSession(state.activeSession, input)
        if (session === state.activeSession) return state
        if (session.status === 'active') return { ...state, activeSession: session }
        const next = { ...state, activeSession: null, sessions: [...state.sessions, session] }
        delete next.resumeCheckpoint
        return next
      })
    },
    [change, clock]
  )

  useEffect(() => {
    let disposed = false
    let release
    const load = async (owned) => {
      try {
        const stored = await repository.load()
        if (disposed) return
        publish(stored)
        canWrite.current = owned
        if (owned && stored.activeSession) {
          const check = clock.reconcileTime(stored.activeSession)
          const reconciled = reduceSession(stored.activeSession, {
            type: check.clockChanged ? 'CLOCK_CHANGE' : 'RECONCILE',
            id: crypto.randomUUID(),
            sessionId: stored.activeSession.id,
            ...check
          })
          if (reconciled !== stored.activeSession) {
            const next = { ...stored, activeSession: reconciled }
            publish(next)
            await persist(next)
          }
        }
      } catch (failure) {
        if (!disposed) {
          setError(failure.message)
          canWrite.current = false
          setReadOnly(true)
        }
      } finally {
        if (!disposed) setReady(true)
      }
    }
    if (!navigator.locks?.request) {
      setReadOnly(true)
      setError(
        'This browser cannot protect an active practice across tabs. Open this practice in a browser with Web Locks support.'
      )
      void load(false)
    } else {
      // WebKit can start the reloaded document before releasing its predecessor's lock.
      const acquire = async (retryReload) => {
        if (disposed) return
        await navigator.locks.request(
          `${databaseName}-controller`,
          { mode: 'exclusive', ifAvailable: true },
          async (lock) => {
            if (disposed) return
            if (!lock && retryReload) {
              await new Promise(resolve => window.setTimeout(resolve, 200))
              return acquire(false)
            }
            if (!lock) {
              setReadOnly(true)
              setError('Another tab owns this practice. Close that tab, then reload here to resume.')
              await load(false)
              return
            }
            setReadOnly(false)
            setError(null)
            await load(true)
            if (!disposed) await new Promise(resolve => { release = resolve })
          }
        )
      }
      // Deferral lets React's development setup/cleanup probe cancel before acquiring a lock.
      Promise.resolve()
        .then(() => acquire(performance.getEntriesByType?.('navigation')[0]?.type === 'reload'))
        .catch((failure) => {
          if (!disposed) {
            setReadOnly(true)
            setError(failure.message)
            setReady(true)
          }
        })
    }
    return () => {
      disposed = true
      canWrite.current = false
      release?.()
    }
  }, [clock, databaseName, persist, publish, repository])

  useEffect(() => {
    if (!ready || readOnly) return
    if (suspended) {
      void command('BACKGROUND')
      return
    }
    const reconcile = () => {
      const check = clock.reconcileTime(current.current.activeSession)
      void command(check.clockChanged ? 'CLOCK_CHANGE' : 'RECONCILE', check)
    }
    reconcile()
    const refresh = () => {
      setNow(clock.now())
      if (document.visibilityState === 'visible') {
        const check = clock.reconcileTime(current.current.activeSession)
        if (check.clockChanged || current.current.activeSession?.timer)
          void command(check.clockChanged ? 'CLOCK_CHANGE' : 'TICK', check)
      }
    }
    const interval = window.setInterval(refresh, 1000)
    const visibility = () => {
      setNow(clock.now())
      if (document.visibilityState === 'hidden') void command('BACKGROUND')
      else reconcile()
    }
    const pageHide = () => {
      void command('BACKGROUND')
    }
    document.addEventListener('visibilitychange', visibility)
    window.addEventListener('pagehide', pageHide)
    return () => {
      clearInterval(interval)
      document.removeEventListener('visibilitychange', visibility)
      window.removeEventListener('pagehide', pageHide)
    }
  }, [clock, command, ready, readOnly, suspended])

  const start = (assignment, origin, coachAssignmentId) =>
    change((state) => {
      if (state.activeSession)
        throw new Error('A practice is already in progress. Resume or finish it before starting another.')
      return {
        ...state,
        activeSession: {
          ...createStartedSession(assignment, {
            id: crypto.randomUUID(),
            now: clock.now(),
            commandId: crypto.randomUUID()
          }),
          origin,
          ...(coachAssignmentId ? { coachAssignmentId } : {})
        }
      }
    })
  // A Resume tap may arrive while Back's pause is still being persisted.
  // Resolve the intent inside the same queue, from the latest committed state;
  // a rendered snapshot can still say working until that earlier write finishes.
  const resume = (sessionId) =>
    change((state) => {
      const session = state.activeSession
      if (!session || session.id !== sessionId) return state
      const row = session.rows.find((item) => item.id === session.currentRowId)
      const type =
        session.phase === 'warmup' && session.warmup.startedAt === null ? 'RESUME_WARMUP'
          : session.phase === 'cooldown' && session.cooldown.begun && session.cooldown.startedAt === null ? 'START_COOLDOWN'
          : session.phase === 'rest' && session.timer?.paused
            ? 'RESUME_REST'
            : session.phase === 'working' && session.practiceTimer?.paused
              ? 'RESUME_PRACTICE'
              : session.phase === 'ready' && row && row.mode !== 'watch'
                ? 'START'
                : null
      if (!type) return state
      const resumed = reduceSession(session, {
        type,
        id: crypto.randomUUID(),
        sessionId,
        rowId: session.currentRowId,
        now: clock.now()
      })
      return resumed === session ? state : { ...state, activeSession: resumed }
    })
  const retrySave = () => {
    queue.current = queue.current.catch(() => {}).then(() => (canWrite.current ? persist(current.current) : null))
    return queue.current
  }
  const updateSession = (kind, id) => {
    const operation = queue.current
      .catch(() => {})
      .then(async () => {
        if (!canWrite.current) return null
        if (saveFailure.current) {
          setError('Save or export your pending changes before changing a session.')
          return null
        }
        setSaving(true)
        try {
          const next = await repository[kind](id, current.current.revision, clock.now())
          publish(next)
          setError(null)
          return next
        } catch (failure) {
          setError(failure.message)
          if (failure instanceof ProgressConflictError) {
            canWrite.current = false
            setReadOnly(true)
          }
          return null
        } finally {
          setSaving(false)
        }
      })
    queue.current = operation
    return operation
  }
  const restore = (imported) => change((state) => mergeProgress(state, imported))
  const active = progress.activeSession
  return {
    progress,
    active,
    view: active ? getSessionView(active, now) : null,
    ready,
    saving,
    error,
    saveFailed: !!saveFailure.current,
    readOnly,
    command,
    setHandsFreeSession,
    start,
    resume,
    retrySave,
    restore,
    resumePartial: (id) => updateSession('resumePartial', id),
    continuePartial: (id) => updateSession('continuePartial', id),
    restartSession: (id) => updateSession('restartSession', id),
    discardActive: (id) => updateSession('discardActive', id),
    deleteSession: (id) => updateSession('deleteSession', id),
    exportData: () => exportProgress(current.current, { now: Date.now() })
  }
}
