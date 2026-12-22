// Forge checkpoint - Day 10: src/hooks/useJobs.ts and the loading state in src/App.tsx
// Copied by Forge into frontend/src/__forge__/day-10/ and run with: vitest run --environment jsdom
// fetch is mocked - no network.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, renderHook, waitFor } from '@testing-library/react'
import type { ComponentType } from 'react'
import * as useJobsModule from '../../hooks/useJobs'
import * as AppModule from '../../App'

type Job = { id: string; title: string; company: string; skills: string[] }
type UseJobs = (url?: string) => { jobs: Job[]; loading: boolean; error: string | null }

const hooks = useJobsModule as unknown as Record<string, unknown>
const useJobs = (hooks.useJobs ?? hooks.default) as UseJobs
const app = AppModule as unknown as Record<string, unknown>
const App = (app.default ?? app.App) as ComponentType

const JOBS: Job[] = [
  { id: 'job-001', title: 'Senior Backend Engineer', company: 'Nimbus Labs', skills: ['python', 'fastapi'] },
  { id: 'job-002', title: 'Founding Full-Stack Engineer', company: 'Kite Health', skills: ['react', 'typescript'] },
]

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } })

/** Replace global fetch; returns the mock so tests can inspect its calls. */
function mockFetch(impl: () => Promise<Response>) {
  const fetchMock = vi.fn(impl)
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}
const never = () => new Promise<Response>(() => {})
const requestedUrl = (fetchMock: ReturnType<typeof vi.fn>) => String(fetchMock.mock.calls[0]?.[0] ?? '')

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('useJobs (day 10)', () => {
  it('is exported from src/hooks/useJobs.ts', () => {
    expect(typeof hooks.useJobs, "add: export function useJobs(url = '/jobs.json') { ... }").toBe('function')
  })

  it('starts with loading=true, jobs=[] and error=null', () => {
    mockFetch(never)
    const { result } = renderHook(() => useJobs())
    expect(result.current.loading, 'loading must be true until the response arrives').toBe(true)
    expect(result.current.jobs, 'jobs must start as an empty array').toEqual([])
    expect(result.current.error, 'error must start as null').toBeNull()
  })

  it("fetches '/jobs.json' by default", () => {
    const fetchMock = mockFetch(never)
    renderHook(() => useJobs())
    expect(fetchMock, 'call fetch() inside useEffect').toHaveBeenCalled()
    expect(requestedUrl(fetchMock), "the default url must be '/jobs.json'").toMatch(/\/jobs\.json$/)
  })

  it('fetches the url it is given', () => {
    const fetchMock = mockFetch(never)
    renderHook(() => useJobs('/api/jobs?limit=5'))
    expect(requestedUrl(fetchMock), 'pass the url argument to fetch').toContain('/api/jobs?limit=5')
  })

  it('returns the jobs once the request succeeds', async () => {
    mockFetch(async () => json(JOBS))
    const { result } = renderHook(() => useJobs())
    await waitFor(() => expect(result.current.loading, 'loading must become false after the data arrives').toBe(false))
    expect(result.current.jobs, 'jobs must be the parsed JSON array').toEqual(JOBS)
    expect(result.current.error, 'error stays null on success').toBeNull()
  })

  it('sets error (a string) when the network fails', async () => {
    mockFetch(async () => {
      throw new TypeError('Failed to fetch')
    })
    const { result } = renderHook(() => useJobs())
    await waitFor(() => expect(result.current.loading, 'loading must become false after a failure too').toBe(false))
    const { error, jobs } = result.current
    expect(typeof error === 'string' && error.length > 0, `error must be a non-empty string, got ${JSON.stringify(error)}`).toBe(true)
    expect(jobs, 'jobs stays an empty array when loading fails').toEqual([])
  })

  it('sets error for an HTTP error status (500)', async () => {
    mockFetch(async () => new Response('Internal Server Error', { status: 500 }))
    const { result } = renderHook(() => useJobs())
    await waitFor(() => expect(result.current.loading, 'loading must become false after a 500').toBe(false))
    const { error } = result.current
    expect(typeof error === 'string' && error.length > 0, `a 500 response must set error (check response.ok), got ${JSON.stringify(error)}`).toBe(true)
  })
})

describe('App (day 10)', () => {
  it("shows 'Loading…' while the jobs are loading", async () => {
    mockFetch(never)
    render(<App />)
    await waitFor(() =>
      expect(document.body.textContent, "App must show 'Loading…' (or 'Loading...') while useJobs is loading").toMatch(/Loading(…|\.\.\.)/),
    )
  })
})
