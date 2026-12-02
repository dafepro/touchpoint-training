import { useCallback, useEffect, useRef, useState } from 'react'

// A tab remembers successful player authentication across navigation and reload.
const connectedKey = 'quicktrack.player-assignments.connected'
function previouslyConnected() {
  try { return sessionStorage.getItem(connectedKey) === '1' } catch { return false }
}

// Account records never enter the offline practice cache. Ignore responses from
// an old role/unmounted screen, and clear records when authentication expires.
export default function useAssignments(coach) {
  const endpoint = `/api/${coach ? 'coach' : 'player'}/assignments`
  const generation = useRef(0)
  const [wasConnected, setWasConnected] = useState(previouslyConnected)
  const [state, setState] = useState({ records: [], loading: true, signedIn: false, error: '', auth: false })
  const [busy, setBusy] = useState(false)
  const refresh = useCallback(async () => {
    const request = ++generation.current
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 8000)
    try {
      const response = await fetch(endpoint, { redirect: 'error', signal: controller.signal })
      if (request !== generation.current) return
      if (response.status === 401 || response.status === 403) {
        setState({ records: [], loading: false, signedIn: false, auth: true, error: '' })
        return
      }
      if (!response.ok) throw new Error('Could not load assignments.')
      const data = await response.json()
      if (request !== generation.current) return
      if (!Array.isArray(data.records)) throw new Error('Assignments unavailable')
      if (!coach) {
        setWasConnected(true)
        try { sessionStorage.setItem(connectedKey, '1') } catch { /* Private browsing can disable storage. */ }
      }
      setState({ records: data.records, loading: false, signedIn: true, auth: false, error: '' })
    } catch (error) {
      if (request === generation.current)
        setState({
          records: [],
          loading: false,
          signedIn: false,
          auth: false,
          error: error instanceof TypeError ? 'Reconnect or sign in again to load assignments.' : error.message
        })
    } finally {
      clearTimeout(timeout)
    }
  }, [endpoint])
  useEffect(() => {
    setState({ records: [], loading: true, signedIn: false, auth: false, error: '' })
    void refresh()
    return () => {
      generation.current++
    }
  }, [refresh])
  async function mutate(input) {
    if (busy) return false
    setBusy(true)
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
        redirect: 'error'
      })
      const data = await response.json()
      if (!response.ok) {
        if (response.status === 401 || response.status === 403)
          setState((s) => ({ ...s, records: [], signedIn: false, auth: true }))
        throw new Error(data.error || 'Could not save')
      }
      await refresh()
      return true
    } catch (error) {
      setState((s) => ({ ...s, error: error.message }))
      return false
    } finally {
      setBusy(false)
    }
  }
  return { ...state, wasConnected, busy, refresh, mutate }
}
