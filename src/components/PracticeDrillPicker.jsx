import { useLayoutEffect, useRef, useState } from 'react'
import { compactTarget } from '../domain/drill-selection.js'
import Dialog from './Dialog.jsx'
import Icon from './Icon.jsx'

export default function PracticeDrillPicker({ drills, drillIndex, rows, onOpen, onSelect, onReview }) {
  const [open, setOpen] = useState(false)
  const currentButton = useRef(null)
  useLayoutEffect(() => {
    const current = currentButton.current
    if (open && current) {
      const list = current.closest('.qt-dialog-body')
      list.scrollTop = Math.max(0, current.offsetTop - (list.clientHeight - current.offsetHeight) / 2)
    }
  }, [open, drillIndex])
  return (
    <>
      <button
        type="button"
        className="pb-drill-picker-trigger"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => {
          onOpen()
          setOpen(true)
        }}
      >
        Drills <span>{drillIndex + 1} of {drills.length}</span>
        <Icon name="down" size={16} />
      </button>
      {open && (
        <Dialog title="Drills in this practice" className="pb-drill-picker" onClose={() => setOpen(false)}>
          <ol>
            {drills.map((drill, index) => {
              const current = index === drillIndex
              const sets = rows.filter((row) => row.drillId === drill.id)
              const done = sets.length > 0 && sets.every((row) => row.status === 'done')
              const started = sets.some((row) => row.status !== 'pending')
              const state = current ? 'Current' : done ? 'Review' : started ? 'Resume' : ''
              return (
                <li key={drill.id}>
                  <button
                    type="button"
                    ref={current ? currentButton : undefined}
                    aria-current={current ? 'step' : undefined}
                    disabled={!current && (done ? !onReview : !onSelect)}
                    onClick={() => {
                      setOpen(false)
                      if (done) onReview?.(drill, index)
                      else if (!current) onSelect?.(drill.id)
                    }}
                  >
                    <span className="pb-picker-number">{done ? <Icon name="check" size={16} /> : index + 1}</span>
                    <span className="pb-picker-name">
                      <strong>{drill.title}</strong>
                      <small>{compactTarget(drill)}</small>
                    </span>
                    {state ? <small className="pb-picker-state">{state}</small> : <Icon name="arrow" size={16} />}
                  </button>
                </li>
              )
            })}
          </ol>
        </Dialog>
      )}
    </>
  )
}
