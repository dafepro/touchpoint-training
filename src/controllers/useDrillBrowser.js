import { useEffect, useRef, useState } from 'react'

const initialBrowse = { limit: 12, search: '', focus: '', setting: '', strategy: 'balanced', videoOnly: false, videoOrder: 'first' }

// The drill picker belongs to this tab. Keep its place through a reload without
// putting transient search text or scrolling coordinates in a player's history.
export default function useDrillBrowser(databaseName, open) {
  const key = `${databaseName}:drill-browser-v1`
  const [initial] = useState(() => {
    try {
      const value = JSON.parse(window.sessionStorage.getItem(key))
      if (value && typeof value.browse === 'object' && value.browse) {
        const browse = { ...initialBrowse }
        for (const name of Object.keys(browse)) {
          if (typeof value.browse[name] === typeof browse[name]) browse[name] = value.browse[name]
        }
        if (!Number.isSafeInteger(browse.limit) || browse.limit < 12) browse.limit = 12
        return {
          browse, rowId: typeof value.rowId === 'string' ? value.rowId : null,
          scrollY: Number.isFinite(value.scrollY) ? Math.max(0, value.scrollY) : 0
        }
      }
    } catch { /* Private storage may be unavailable. */ }
    return { browse: initialBrowse, scrollY: 0, rowId: null }
  })
  const [browse, setBrowse] = useState(initial.browse)
  const scroll = useRef(initial.scrollY)
  const row = useRef(initial.rowId)
  const remember = (rowId = row.current) => {
    row.current = rowId
    scroll.current = window.scrollY
    try {
      window.sessionStorage.setItem(key, JSON.stringify({ browse, scrollY: scroll.current, rowId }))
    } catch { /* In-memory return still works in this tab. */ }
  }
  useEffect(() => {
    if (!open) return
    const save = () => remember(document.activeElement?.dataset.drillRow || row.current)
    window.addEventListener('pagehide', save)
    return () => window.removeEventListener('pagehide', save)
  }, [open, key, browse])
  return { browse, setBrowse, scroll, row, remember }
}
