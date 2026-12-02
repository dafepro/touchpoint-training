import { useEffect, useRef, useState } from 'react'
import Dialog from './Dialog.jsx'
import Icon from './Icon.jsx'

const preferenceKey = 'quicktrack.coach-alerts.v1'

function readPreference() {
  try {
    return localStorage.getItem(preferenceKey) === 'on'
  } catch {
    return false
  }
}

function focusRequest(id) {
  const card = document.getElementById(`coach-request-${id}`)
  card?.focus({ preventScroll: true })
  card?.scrollIntoView({ block: 'center' })
}

export default function CoachReadyAlerts({ jobs }) {
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [enabled, setEnabled] = useState(readPreference)
  const [permission, setPermission] = useState(
    () => globalThis.Notification?.permission,
  )
  const [message, setMessage] = useState('')
  const [readyNotice, setReadyNotice] = useState(null)
  const previous = useRef(null)

  const updatePreference = (value) => {
    setEnabled(value)
    try {
      localStorage.setItem(preferenceKey, value ? 'on' : 'off')
    } catch {
      // The preference still applies to this tab.
    }
  }

  useEffect(() => {
    const last = previous.current
    previous.current = new Map(jobs.map((job) => [job.id, !!job.practiceUrl]))
    const published = jobs.filter(
      (job) => job.practiceUrl && last?.get(job.id) === false,
    )
    if (!published.length) return
    const title =
      published.length === 1
        ? 'Practice ready'
        : `${published.length} practices ready`
    setReadyNotice({ id: published[0].id, title })
    if (!enabled || globalThis.Notification?.permission !== 'granted') return
    try {
      const alert = new Notification(title, {
        body: 'Open Coach’s desk to share the practice link.',
        tag: `quicktrack-ready-${published[0].id}`,
      })
      alert.onclick = () => {
        window.focus()
        focusRequest(published[0].id)
        alert.close()
      }
    } catch {
      updatePreference(false)
      setMessage('This browser shows ready updates here in Coach’s desk.')
    }
  }, [jobs, enabled])

  const toggle = async () => {
    setMessage('')
    if (enabled && permission === 'granted') {
      updatePreference(false)
      return
    }
    try {
      const granted = await Notification.requestPermission()
      setPermission(granted)
      updatePreference(granted === 'granted')
      if (granted === 'denied')
        setMessage(
          'Allow notifications in your browser settings to enable alerts.',
        )
    } catch {
      setMessage('This browser shows ready updates here in Coach’s desk.')
    }
  }

  const on = enabled && permission === 'granted'
  return (
    <>
      {globalThis.Notification?.requestPermission && (
        <button className="pb-coach-alert-settings" type="button" aria-haspopup="dialog" aria-label="Alert settings"
          onClick={() => setSettingsOpen(true)}>
          <Icon name="bell" size={16} /> Alerts
        </button>
      )}
      <span className="qt-visually-hidden" role="status">{readyNotice?.title}</span>
      {jobs.length > 1 && jobs.some(job => job.id === readyNotice?.id && job.practiceUrl) && (
        <button className="pb-coach-ready-notice" type="button" onClick={() => focusRequest(readyNotice.id)}>
          {readyNotice.title} <Icon name="arrow" size={14} />
        </button>
      )}
      {settingsOpen && (
        <Dialog title="Alert settings" onClose={() => setSettingsOpen(false)}>
          <div className="pb-coach-alert-controls">
            <button type="button" aria-pressed={on} onClick={toggle}>
              <Icon name="bell" size={16} /> Browser alerts
            </button>
            <small>{on ? 'On' : 'Off'}</small>
          </div>
          <p>Get a notification when a practice is ready while this page is open.</p>
          <p role="status">{message}</p>
        </Dialog>
      )}
    </>
  )
}
