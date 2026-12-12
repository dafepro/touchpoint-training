import { useEffect, useRef, useState } from 'react'
import { initialDrillBrowse } from '../domain/drill-selection.js'

// The drill picker belongs to this tab. Keep its place through a reload without
// putting transient search text or scrolling coordinates in a player's history.
export default function useDrillBrowser(databaseName, open) {
  const key = `${databaseName}:drill-browser-v1`
  const [initial] = useState(() => {
    try {
      const value = JSON.parse(window.sessionStorage.getItem(key))
      if (value && typeof value.browse === 'object' && value.browse) {
        const browse = { ...initialDrillBrowse }
        for (const name of Object.keys(browse)) {
          if (typeof value.browse[name] === typeof browse[name]) browse[name] = value.browse[name]
        }
        if (!Number.isSafeInteger(browse.limit) || browse.limit < 12) browse.limit = 12
        return {
          browse,
          order: Array.isArray(value.order) ? value.order.filter(id => typeof id === 'string') : [],
          rowId: typeof value.rowId === 'string' ? value.rowId : null,
          scrollY: Number.isFinite(value.scrollY) ? Math.max(0, value.scrollY) : 0
        }
      }
    } catch { /* Private storage may be unavailable. */ }
    return { browse: initialDrillBrowse, scrollY: 0, rowId: null, order: [] }
  })
  const [browse, setBrowse] = useState(initial.browse)
  const scroll = useRef(initial.scrollY)
  const row = useRef(initial.rowId)
  const order = useRef(initial.order)
  const freshVisit = () => {
    order.current = []
    row.current = null
    scroll.current = 0
  }
  const changeBrowse = (update) => {
    order.current = []
    setBrowse(update)
  }
  const remember = (rowId = row.current) => {
    row.current = rowId
    scroll.current = window.scrollY
    // Recording a drill changes the recommender immediately. Restore the rows
    // the player actually saw until they make a new browse or filter choice.
    order.current = Array.from(document.querySelectorAll('#training-main [data-drill-row]'), node => node.dataset.drillRow)
    try {
      window.sessionStorage.setItem(key, JSON.stringify({ browse, scrollY: scroll.current, rowId, order: order.current }))
    } catch { /* In-memory return still works in this tab. */ }
  }
  useEffect(() => {
    if (!open) return
    const save = () => remember(document.activeElement?.dataset.drillRow || row.current)
    window.addEventListener('pagehide', save)
    return () => window.removeEventListener('pagehide', save)
  }, [open, key, browse])
  return { browse, changeBrowse, scroll, row, order, freshVisit, remember }
}
