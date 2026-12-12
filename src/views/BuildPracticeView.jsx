import { useMemo, useRef, useState } from 'react'
import { rankTrainingDrills } from '../domain/recommendations.js'
import { SKILL_REGISTRY } from '../domain/metadata.js'
import { Button, EmptyState, countLabel } from '../components/ui.jsx'
import Dialog from '../components/Dialog.jsx'
import Icon from '../components/Icon.jsx'
import { hasDemonstration, orderDrillsByVideo } from '../domain/drill-library.js'
import { initialDrillBrowse, isActiveStandaloneDrill, isDrillSelected, drillSelectionKey, toggleDrillSelection, drillSetup, drillMatchesSearch, skillLabel } from '../domain/drill-selection.js'

const quickSkills = ['futbol:agility', 'futbol:passing', 'futbol:ball-control']
const sortedSkills = Object.keys(SKILL_REGISTRY).sort((a, b) => skillLabel(a).localeCompare(skillLabel(b)))
const emptyDraft = { title: '', drills: [] }

export default function BuildPracticeView({ draft = emptyDraft, onChange, library, history = [], activeSession, browseState, onBrowseChange, returnOrder, onPreview, onSelect, onStart, onCustom, disabled = false }) {
  const [localBrowse, setLocalBrowse] = useState(initialDrillBrowse)
  const browse = { ...initialDrillBrowse, ...(browseState || localBrowse) }
  const setBrowse = onBrowseChange || setLocalBrowse
  const { limit, search, focus, setting, strategy, videoOnly, videoOrder } = browse
  const rankingDraft = useRef(draft.drills)
  const field = name => value => {
    if (['focus', 'setting', 'strategy', 'videoOrder'].includes(name)) rankingDraft.current = draft.drills
    setBrowse(current => ({ ...current, limit: 12, [name]: value }))
  }
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [announcement, setAnnouncement] = useState('')
  const searchInput = useRef(null)
  const playableOnly = Boolean(onStart)
  const ranked = useMemo(() => orderDrillsByVideo(rankTrainingDrills(library.map((drill, index) => ({ candidateId: `library-${index}`, drill })), {
    now: Date.now(), history, activeSession, strategy, plannedDrills: rankingDraft.current,
    requiredTags: focus ? [focus] : [], context: setting ? { setting } : {}
  }).filter(({ drill }) => (!playableOnly || drill.mode !== 'watch') && drillMatchesSearch(drill, search)), videoOnly ? 'only' : videoOrder), [videoOrder, videoOnly, library, history, activeSession, strategy, focus, setting, search, playableOnly])
  const suggestions = useMemo(() => {
    if (!returnOrder?.length) return ranked
    const positions = new Map(returnOrder.map((id, index) => [id, index]))
    return [...ranked].sort((a, b) =>
      (positions.get(a.drill.id) ?? positions.size) - (positions.get(b.drill.id) ?? positions.size))
  }, [ranked, returnOrder])
  const reset = (clearSearch = false) => {
    rankingDraft.current = draft.drills
    setBrowse(current => ({
      ...current, search: clearSearch ? '' : current.search, focus: '', setting: '', videoOnly: false,
      strategy: 'balanced', limit: 12
    }))
  }
  const choose = drill => {
    if (onSelect) { onSelect(drill); return }
    const selected = isDrillSelected(draft, drill)
    const next = toggleDrillSelection(draft, drill)
    onChange(next)
    setAnnouncement(`${drill.title} ${selected ? 'removed' : 'added'}. ${countLabel(next.drills.length, 'drill')} in your practice.`)
  }
  const filterCount = Number(!!focus) + Number(!!setting) + Number(videoOnly)
  return <div className="qt-view qt-builder qt-selection pb-drill-picker">
    {!onStart && <div className="pb-picker-context"><span>{onSelect ? 'Choose a replacement drill' : `Adding to ${draft.title || 'your practice'}`}</span>{onCustom && <Button variant="text" icon="plus" disabled={disabled} onClick={onCustom}>My own drill</Button>}</div>}
    <section className="qt-selection-library" aria-label="Drill library">
      <div className="qt-search-row">
        <label className="qt-practice-search">
          <Icon name="search" size={18} />
          <input type="search" ref={searchInput} aria-label="Search drills" placeholder="Search drills…"
            value={search} onChange={event => field('search')(event.target.value)} />
        </label>
        <button type="button" className="qt-filter-button" aria-haspopup="dialog" aria-expanded={filtersOpen}
          aria-label={`Filters${filterCount ? `, ${filterCount} active` : ''}`} onClick={() => setFiltersOpen(true)}>
          <Icon name="filter" size={16} /> Filters {filterCount > 0 && <b>{filterCount}</b>}
        </button>
      </div>
      <div className="qt-quick-filters" role="group" aria-label="Quick filters">
        <button type="button" aria-pressed={videoOnly} onClick={() => field('videoOnly')(!videoOnly)}>
          <Icon name="video" size={14} /> With video
        </button>
        {quickSkills.map(tag => (
          <button type="button" key={tag} aria-pressed={focus === tag}
            onClick={() => field('focus')(focus === tag ? '' : tag)}>{skillLabel(tag)}</button>
        ))}
      </div>
      {(setting || (focus && !quickSkills.includes(focus))) && (
        <p className="qt-filter-summary">{[focus && !quickSkills.includes(focus) && skillLabel(focus), setting].filter(Boolean).join(' · ')}</p>
      )}
      <div className="pb-picker-summary">
        <span role="status">{countLabel(suggestions.length, 'drill')}</span>
        {filterCount > 0 && <button type="button" className="pb-clear-filters" onClick={() => reset()}>Clear filters</button>}
        <label className="qt-inline-sort">
          <span className="qt-live-status">Sort drills</span>
          <select value={videoOrder} onChange={event => field('videoOrder')(event.target.value)}>
            <option value="first">Video first</option><option value="all">Suggested</option>
          </select>
        </label>
      </div>
      <div className="qt-selection-rows">{suggestions.slice(0, limit).map(({ candidateId, drill }, index) => {
        const resuming = onStart && isActiveStandaloneDrill(activeSession, drill)
        const selectedDrill = draft.drills.find(item => drillSelectionKey(item) === drillSelectionKey(drill))
        const selected = !!selectedDrill, video = hasDemonstration(drill), shown = selectedDrill || drill
        return (
          <article className="qt-selection-row" data-selected={!onSelect && selected} key={candidateId}>
            <button className="qt-selection-preview" type="button" aria-haspopup="dialog"
              aria-label={`Preview ${drill.title}`} onClick={() => onPreview?.(shown, index)}>
              <span className={`qt-selection-glyph${video ? ' has-video' : ''}`}>
                <Icon name={video ? 'video' : 'ball'} size={20}/>
              </span>
              <span className="qt-selection-copy">
                <strong>{drill.title}</strong><small>{drillSetup(shown)}</small>
                {video && <em>Video demonstration</em>}
              </span>
            </button>
            {onStart ? (
              <button className="pb-start-library-drill" type="button" disabled={disabled}
                id={`library-run-${drill.id}`} data-drill-row={drill.id}
                aria-label={`${resuming ? 'Resume' : 'Start'} ${drill.title}`} onClick={() => onStart(drill)}>
                {resuming ? 'Resume' : 'Start'} <Icon name="arrow" size={14}/>
              </button>
            ) : (
              <button type="button" className="qt-select-drill" disabled={disabled || (!onSelect && !selected && draft.drills.length >= 100)}
                aria-pressed={onSelect ? undefined : selected} onClick={() => choose(drill)}
                aria-label={`${onSelect ? 'Choose' : selected ? 'Remove' : 'Add'} ${drill.title}`}>
                <span className="qt-select-plus"><Icon name={onSelect ? 'arrow' : 'plus'} size={20}/></span>
                <span className="qt-select-check"><Icon name="check" size={20}/></span>
              </button>
            )}
          </article>
        )
      })}</div>
      {suggestions.length > limit && <Button variant="secondary" className="qt-more-drills" onClick={() => field('limit')(limit + 12)}>Show more · {suggestions.length - limit} remaining</Button>}
      {!suggestions.length && <EmptyState title="No matching drills" action="Show all drills" onAction={() => { reset(true); searchInput.current?.focus({ preventScroll: true }) }}>Try a different skill or search.</EmptyState>}
    </section>
    <p className="qt-live-status" role="status">{announcement}</p>
    {filtersOpen && <Dialog className="qt-selection-dialog qt-filter-dialog" title="Find your drills" onClose={() => setFiltersOpen(false)} actions={close => <Button onClick={close}>Show {countLabel(suggestions.length, 'drill')}</Button>}><div className="qt-selection-filter-fields"><label className="qt-field">Skill<select value={focus} onChange={event => field('focus')(event.target.value)}><option value="">All skills</option>{sortedSkills.map(tag => <option key={tag} value={tag}>{skillLabel(tag)}</option>)}</select></label><label className="qt-field">Setting<select value={setting} onChange={event => field('setting')(event.target.value)}><option value="">Any setting</option><option value="outdoor">Outdoor</option><option value="indoor">Indoor</option></select></label><label className="qt-video-filter"><span><Icon name="video" size={18}/>Only drills with video</span><input type="checkbox" checked={videoOnly} onChange={event => field('videoOnly')(event.target.checked)}/></label><label className="qt-field">Suggested order<select value={strategy} onChange={event => field('strategy')(event.target.value)}><option value="balanced">Balance my skills</option><option value="reinforce">Reinforce recent skills</option><option value="diversify">Try something different</option></select></label><Button variant="text" onClick={() => reset()}>Reset filters</Button></div></Dialog>}
  </div>
}
