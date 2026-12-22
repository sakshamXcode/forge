// Forge checkpoint - Day 9: src/components/JobList.tsx
// Copied by Forge into frontend/src/__forge__/day-09/ and run with: vitest run --environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import type { ComponentType } from 'react'
import * as JobListModule from '../../components/JobList'

type Job = { id: string; title: string; company: string; skills: string[] }
type Props = { jobs: Job[]; filter: string }

const mod = JobListModule as unknown as Record<string, unknown>
const JobList = (mod.default ?? mod.JobList) as ComponentType<Props>

const JOBS: Job[] = [
  { id: 'job-001', title: 'Senior Backend Engineer', company: 'Nimbus Labs', skills: ['python', 'fastapi', 'redis'] },
  { id: 'job-002', title: 'Founding Full-Stack Engineer', company: 'Kite Health', skills: ['typescript', 'react', 'nextjs'] },
  { id: 'job-008', title: 'Machine Learning Engineer', company: 'Sentiq', skills: ['pytorch', 'docker'] },
  { id: 'job-013', title: 'Python Wizard', company: 'Spellbook', skills: ['go'] },
]
const SAVE = /^\s*save\s*$/i
const NO_MATCH = /no jobs match/i

/** ids of the jobs whose JobCard (title heading) is on screen */
const shown = () => JOBS.filter((job) => screen.queryAllByRole('heading', { name: job.title }).length > 0).map((job) => job.id)
const saveButtons = () => screen.queryAllByRole('button', { name: SAVE }).length
const noMatchShown = () => screen.queryAllByText(NO_MATCH).length > 0

const consoleErrors: string[] = []
beforeAll(() => {
  const original = console.error.bind(console)
  vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
    consoleErrors.push(args.map(String).join(' '))
    original(...args)
  })
})
afterEach(cleanup)

describe('JobList (day 9)', () => {
  it('is the default export of src/components/JobList.tsx', () => {
    expect(typeof mod.default, 'add: export default function JobList({ jobs, filter }) { ... }').not.toBe('undefined')
  })

  it('shows every job when the filter is empty', () => {
    render(<JobList jobs={JOBS} filter="" />)
    expect(shown(), 'an empty filter shows all jobs (each as a JobCard with its title heading)').toEqual(JOBS.map((j) => j.id))
  })

  it('renders a JobCard (with its Save button) per visible job', () => {
    render(<JobList jobs={JOBS} filter="" />)
    expect(saveButtons(), 'render <JobCard job={job} /> from ./JobCard for every visible job').toBe(JOBS.length)
  })

  it('keeps jobs that have a skill containing the filter, case-insensitively', () => {
    render(<JobList jobs={JOBS} filter="PY" />)
    expect(shown(), "filter 'PY' must match the skills 'python' and 'pytorch'").toEqual(['job-001', 'job-008'])
    expect(saveButtons(), 'only visible jobs get a JobCard').toBe(2)
  })

  it('matches any part of a skill name', () => {
    render(<JobList jobs={JOBS} filter="script" />)
    expect(shown(), "filter 'script' is a substring of 'typescript'").toEqual(['job-002'])
  })

  it('filters on skills, not on titles', () => {
    render(<JobList jobs={JOBS} filter="python" />)
    expect(shown(), "'Python Wizard' has no python skill, so filter 'python' shows only job-001").toEqual(['job-001'])
  })

  it('shows "No jobs match" when nothing matches', () => {
    render(<JobList jobs={JOBS} filter="cobol" />)
    expect(noMatchShown(), "render the text 'No jobs match' when no job matches").toBe(true)
    expect(saveButtons(), 'no JobCards when nothing matches').toBe(0)
  })

  it('shows "No jobs match" for an empty list', () => {
    render(<JobList jobs={[]} filter="" />)
    expect(noMatchShown(), "with jobs={[]} nothing matches, so show 'No jobs match'").toBe(true)
  })

  it('does not show "No jobs match" while jobs are visible', () => {
    render(<JobList jobs={JOBS} filter="react" />)
    expect(noMatchShown(), "'No jobs match' must only appear when the list is empty").toBe(false)
    expect(shown()).toEqual(['job-002'])
  })

  it('gives every JobCard a key (no React key warning)', () => {
    render(<JobList jobs={JOBS} filter="" />)
    const keyWarnings = consoleErrors.filter((message) => message.includes('"key"'))
    expect(keyWarnings, 'add key={job.id} to the element you return from jobs.map(...)').toEqual([])
  })
})
