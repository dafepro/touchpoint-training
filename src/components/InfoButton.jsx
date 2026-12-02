import Icon from './Icon.jsx'

export default function InfoButton({ children, open, onOpen }) {
  return (
    <button type="button" className="pb-info-trigger" aria-haspopup="dialog" aria-expanded={open}
      onClick={(event) => {
        // Touch Safari doesn't focus tapped buttons. Give the sheet a return target.
        event.currentTarget.focus({ preventScroll: true })
        onOpen()
      }}>
      <Icon name="info" size={17} /> {children}
    </button>
  )
}
