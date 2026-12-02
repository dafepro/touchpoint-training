// @vitest-environment happy-dom
import React from 'react'
import { afterEach, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react'
import AssignmentsView from './AssignmentsView.jsx'
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})
const record = {
  id: 'assignment',
  revision: 0,
  status: 'pending',
  coachEmail: 'coach@example.com',
  practice: { id: 'p', revision: 'v1', title: 'Close control', drills: [] }
}
it('requires explicit acceptance before offering start or submission', async () => {
  const fetcher = vi.fn(async (url, options) =>
    Response.json(options?.method === 'POST' ? { ok: true } : { records: [record] })
  )
  vi.stubGlobal('fetch', fetcher)
  render(<AssignmentsView coach={false} practices={[]} sessions={[]} onStart={() => {}} />)
  await screen.findByText('Close control')
  expect(screen.queryByText('Start practice')).toBeNull()
  fireEvent.click(screen.getByText('Accept assignment'))
  await waitFor(() => expect(fetcher.mock.calls.some(([, o]) => o?.method === 'POST')).toBe(true))
  const request = fetcher.mock.calls.find(([, o]) => o?.method === 'POST')[1]
  expect(JSON.parse(request.body)).toEqual({ id: 'assignment', revision: 0, action: 'accept' })
})
it('keeps sign-in failures recoverable without exposing records', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Response.json({ error: 'Sign in required' }, { status: 401 }))
  )
  render(<AssignmentsView coach={false} practices={[]} sessions={[]} onStart={() => {}} />)
  await screen.findByText('Continue with Google')
  expect(screen.getByText('Continue with Google').getAttribute('href')).toBe('/api/player/login')
  expect(screen.queryByText('Close control')).toBeNull()
})

it.each(['unauthorized', 'redirect'])('removes loaded records when account access fails: %s', async (failure) => {
  let expired = false
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => {
      if (expired && failure === 'redirect') throw new TypeError('Failed to fetch')
      return expired
        ? Response.json({ error: 'Sign in required' }, { status: 401 })
        : Response.json({ records: [record] })
    })
  )
  render(<AssignmentsView sessions={[]} />)
  await screen.findByText('Close control')
  expired = true
  fireEvent.click(screen.getByRole('button', { name: 'Refresh assignments' }))
  await screen.findByText(failure === 'redirect' ? 'Sign in for coach assignments' : 'Continue with Google')
  expect(screen.queryByText('Close control')).toBeNull()
})

it('keeps a failed first connection secondary and leaves the local practice playable', async () => {
  sessionStorage.clear()
  const fetcher = vi.fn(async () => { throw new TypeError('Failed to fetch') })
  vi.stubGlobal('fetch', fetcher)
  render(<AssignmentsView embedded fallback={<button>Start featured practice</button>} />)
  expect(screen.getByRole('button', { name: 'Start featured practice' })).toBeTruthy()
  await waitFor(() => expect(fetcher).toHaveBeenCalled())
  fireEvent.click(screen.getByRole('button', { name: 'Coach assignments' }))
  await screen.findByRole('link', { name: 'Sign in for coach assignments' })
  expect(screen.queryByRole('button', { name: 'Retry connection' })).toBeNull()
  expect(screen.queryByText('Failed to fetch')).toBeNull()
})

it('leads with an accepted practice and keeps a pending invitation available on demand', async () => {
  const ready = { ...record, id: 'ready', status: 'accepted', practice: { ...record.practice, title: 'Ready practice' } }
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ records: [record, ready] })))
  render(<AssignmentsView embedded sessions={[]} fallback={<button>Featured practice</button>} />)
  await screen.findByRole('button', { name: 'Start practice' })
  expect(screen.getByRole('article', { name: 'Ready practice' })).toBeTruthy()
  expect(screen.queryByRole('button', { name: 'Accept assignment' })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Other assignments · 1' }))
  expect(screen.getByRole('button', { name: 'Accept assignment' })).toBeTruthy()
})

it('waits for a returning player’s assignments before offering a featured start', async () => {
  let respond
  const fetcher = vi.fn()
    .mockResolvedValueOnce(Response.json({ records: [] }))
    .mockImplementationOnce(() => new Promise(resolve => { respond = resolve }))
  vi.stubGlobal('fetch', fetcher)
  const home = <AssignmentsView embedded fallback={<button>Start featured practice</button>} />
  const first = render(home)
  await screen.findByText('No coach assignments yet.')
  first.unmount()
  render(home)
  await screen.findByText('Checking coach assignments')
  expect(screen.queryByRole('button', { name: 'Start featured practice' })).toBeNull()
  respond(Response.json({ records: [record] }))
  await screen.findByRole('button', { name: 'Accept assignment' })
})
