// @vitest-environment happy-dom
// These tests simulate native media notifications; real playback is covered by e2e/media.spec.js.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import DrillDemonstration from './DrillDemonstration.jsx'

const media = { id: 'touches', status: 'approved', path: '/media/touches' }
const button = name => screen.getByRole('button', { name, exact: true })
const mount = () => {
  const result = render(<DrillDemonstration media={media} title="Close touches" />)
  return { ...result, player: result.container.querySelector('video') }
}
beforeEach(() => { vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {}) })
afterEach(() => { cleanup(); vi.restoreAllMocks() })

describe('demonstration mute intent', () => {
  it.each(['volumechange', 'ratechange', 'seeked'])('retains mute when a native %s notification resets the pipeline', event => {
    const { player } = mount()
    expect(player.muted).toBe(true)
    expect(player.defaultMuted).toBe(true)
    act(() => {
      player.muted = false
      player.dispatchEvent(new Event(event))
    })
    expect(player.muted).toBe(true)
    expect(player.defaultMuted).toBe(true)
    expect(button('Unmute video')).toBeTruthy()
  })

  it('keeps explicit unmute across native changes, and remutes only when requested', () => {
    const { player } = mount()
    fireEvent.click(button('Unmute video'))
    expect(player.muted).toBe(false)
    expect(player.defaultMuted).toBe(false)
    act(() => player.dispatchEvent(new Event('ratechange')))
    expect(player.muted).toBe(false)
    expect(button('Mute video')).toBeTruthy()
    fireEvent.click(button('Mute video'))
    act(() => { player.muted = false; player.dispatchEvent(new Event('volumechange')) })
    expect(player.muted).toBe(true)
    expect(button('Unmute video')).toBeTruthy()
  })

  it('honors native fullscreen audio changes but starts the next demonstration muted', () => {
    const { player, rerender } = mount()
    Object.defineProperty(player, 'webkitDisplayingFullscreen', { configurable: true, value: true })
    act(() => { player.muted = false; player.dispatchEvent(new Event('volumechange')) })
    expect(button('Mute video')).toBeTruthy()
    expect(player.defaultMuted).toBe(false)
    Object.defineProperty(player, 'webkitDisplayingFullscreen', { configurable: true, value: false })
    act(() => player.dispatchEvent(new Event('seeked')))
    expect(player.muted).toBe(false)
    rerender(<DrillDemonstration media={media} title="Next demonstration" />)
    expect(player.muted).toBe(true)
    expect(player.defaultMuted).toBe(true)
    expect(button('Unmute video')).toBeTruthy()
  })
})

describe('movement help without external video', () => {
  const drill = {
    id: 'bridges', title: 'Glute bridges', mode: 'reps', sets: 1, reps: 10,
    instructions: 'Lie on your back with feet flat. Raise your hips, hold for 3 seconds, then lower slowly.',
    media: { id: 'youtube-ABCDEFGHIJK', provider: 'youtube', youtubeId: 'ABCDEFGHIJK', status: 'approved' }
  }

  it('opens the illustrated movement immediately and makes the source video optional', () => {
    const { container } = render(<DrillDemonstration drill={drill} autoPlay />)
    expect(screen.getByRole('region', { name: 'Movement steps' })).toBeTruthy()
    expect(screen.getAllByRole('listitem')).toHaveLength(3)
    expect(container.querySelectorAll('.qt-movement-art svg')).toHaveLength(3)
    expect(container.querySelector('iframe, video, img[src]')).toBeNull()
    expect(screen.getByText(/hold for 3 seconds/i)).toBeTruthy()
    expect(button('Play video')).toBeTruthy()
  })

  it('shows the authored steps and a working retry if approved hosted footage fails', () => {
    const failed = vi.fn()
    const { container } = render(<DrillDemonstration drill={{ ...drill, media }} onPlaybackError={failed} />)
    const hosted = container.querySelector('video')
    expect(hosted?.getAttribute('src')).toBe(media.path)
    fireEvent.error(hosted)
    expect(screen.getByRole('region', { name: 'Movement steps' })).toBeTruthy()
    expect(screen.getByText('Video could not play')).toBeTruthy()
    expect(failed).toHaveBeenCalledTimes(1)
    fireEvent.click(button('Retry video'))
    expect(container.querySelector('video')?.getAttribute('src')).toBe(media.path)
    fireEvent.click(button('Movement steps'))
    expect(container.querySelector('video')).toBeNull()
  })

  it('keeps the local instructions for unfamiliar or revoked footage without a guessed illustration', () => {
    const unfamiliar = {
      ...drill, title: 'Coach combination', instructions: 'Turn after the third touch. Pass with your left foot.',
      media: { ...drill.media, status: 'revoked' }
    }
    const { container } = render(<DrillDemonstration drill={unfamiliar} />)
    expect(screen.getByText('Turn after the third touch.')).toBeTruthy()
    expect(screen.getByText('Pass with your left foot.')).toBeTruthy()
    expect(container.querySelector('.qt-movement-art, iframe, video')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Play video' })).toBeNull()
  })

  it('still waits for an explicit video request when only credits were supplied', () => {
    const reference = { ...drill, title: 'Coach reference', instructions: 'Demonstration: Coach footage.' }
    const { container } = render(<DrillDemonstration drill={reference} autoPlay />)
    expect(screen.getByText('Movement steps haven’t been added for this drill.')).toBeTruthy()
    expect(button('Play video')).toBeTruthy()
    expect(container.querySelector('iframe, video, img[src]')).toBeNull()
  })
})
