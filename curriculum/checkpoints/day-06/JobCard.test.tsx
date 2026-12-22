// Forge checkpoint - Day 6: src/components/JobCard.tsx
// Copied by Forge into frontend/src/__forge__/day-06/ and run with: vitest run --environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { ComponentType } from 'react'
import * as JobCardModule from '../../components/JobCard'

type Job = { id: string; title: string; company: string; skills: string[] }
type Props = { job: Job; onSave?: (id: string) => void }

const mod = JobCardModule as unknown as Record<string, unknown>
const JobCard = (mod.default ?? mod.JobCard) as ComponentType<Props>

const job: Job = {
  id: 'job-001',
  title: 'Senior Backend Engineer',
  company: 'Nimbus Labs',
  skills: ['python', 'fastapi', 'redis'],
}
const SAVE = /^\s*save\s*$/i

/** Elements whose own text (not counting child elements) shows `text`; chip decorations like '#' are ignored. */
function elementsShowing(container: HTMLElement, text: string): Element[] {
  const wanted = text.toLowerCase()
  return Array.from(container.querySelectorAll('*')).filter((el) => {
    const own = Array.from(el.childNodes)
      .filter((node) => node.nodeType === Node.TEXT_NODE)
      .map((node) => node.textContent ?? '')
      .join('')
    return own.trim().replace(/^[#•·\-\s]+|[,;\s]+$/g, '').toLowerCase() === wanted
  })
}

afterEach(cleanup)

describe('JobCard (day 6)', () => {
  it('is the default export of src/components/JobCard.tsx', () => {
    expect(typeof mod.default, 'add: export default function JobCard({ job, onSave }) { ... }').not.toBe('undefined')
  })

  it('renders the title inside an h2 or h3 heading', () => {
    render(<JobCard job={job} />)
    const heading = screen.getByRole('heading', { name: job.title })
    const level = /^H[1-6]$/.test(heading.tagName) ? Number(heading.tagName[1]) : Number(heading.getAttribute('aria-level'))
    expect([2, 3], `put the title in an <h2> or <h3> (found <${heading.tagName.toLowerCase()}>)`).toContain(level)
  })

  it('shows the company name', () => {
    const { container } = render(<JobCard job={job} />)
    expect(container.textContent, 'render job.company').toContain('Nimbus Labs')
  })

  it('renders one element per skill showing the skill text', () => {
    const { container } = render(<JobCard job={job} />)
    const missing = job.skills.filter((skill) => elementsShowing(container, skill).length === 0)
    expect(missing, 'render each skill in its own element, e.g. job.skills.map((s) => <li key={s}>{s}</li>)').toEqual([])
  })

  it('has a Save button that calls onSave(job.id)', () => {
    const onSave = vi.fn()
    render(<JobCard job={job} onSave={onSave} />)
    fireEvent.click(screen.getByRole('button', { name: SAVE }))
    expect(onSave, 'clicking Save must call onSave exactly once').toHaveBeenCalledTimes(1)
    expect(onSave, 'onSave must receive the job id').toHaveBeenCalledWith('job-001')
  })

  it('works without onSave (the prop is optional)', () => {
    const errors: string[] = []
    const onError = (event: ErrorEvent) => {
      errors.push(String(event.error))
      event.preventDefault()
    }
    window.addEventListener('error', onError)
    try {
      render(<JobCard job={job} />)
      fireEvent.click(screen.getByRole('button', { name: SAVE }))
    } finally {
      window.removeEventListener('error', onError)
    }
    expect(errors, 'clicking Save without an onSave prop must not throw - call onSave?.(job.id)').toEqual([])
  })

  it('renders a job that has no skills', () => {
    render(<JobCard job={{ ...job, skills: [] }} />)
    expect(screen.getByRole('heading', { name: job.title }), 'a job with skills: [] must still render').toBeTruthy()
    expect(screen.getByRole('button', { name: SAVE })).toBeTruthy()
  })
})
