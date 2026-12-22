// Forge checkpoint - Day 11: src/components/JobDetail.tsx
// Copied by Forge into frontend/src/__forge__/day-11/ and run with: vitest run --environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import type { ComponentType } from 'react'
import * as JobDetailModule from '../../components/JobDetail'

type Job = { id: string; title: string; company: string; text?: string }
type Props = { job: Job | null }

const mod = JobDetailModule as unknown as Record<string, unknown>
const JobDetail = (mod.default ?? mod.JobDetail) as ComponentType<Props>

const job: Job = {
  id: 'job-003',
  title: 'AI Engineer - LLM Applications',
  company: 'Orbital AI',
  text: 'Build RAG pipelines and evals for enterprise search.',
}
const other: Job = { id: 'job-010', title: 'Junior Software Engineer', company: 'Brightpath Edu', text: 'Flask and SQL.' }
const SELECT = /select a job/i
const selectShown = () => SELECT.test(document.body.textContent ?? '')

afterEach(cleanup)

describe('JobDetail (day 11)', () => {
  it('is the default export of src/components/JobDetail.tsx', () => {
    expect(typeof mod.default, 'add: export default function JobDetail({ job }) { ... }').not.toBe('undefined')
  })

  it("shows 'Select a job' when job is null", () => {
    render(<JobDetail job={null} />)
    expect(selectShown(), "with job={null} render the text 'Select a job'").toBe(true)
  })

  it('renders the title in a heading', () => {
    render(<JobDetail job={job} />)
    expect(screen.getByRole('heading', { name: job.title }), 'put job.title in a heading (h2/h3)').toBeTruthy()
  })

  it('shows the company and the text', () => {
    const { container } = render(<JobDetail job={job} />)
    expect(container.textContent, 'render job.company').toContain('Orbital AI')
    expect(container.textContent, 'render job.text').toContain(job.text)
  })

  it("does not show 'Select a job' when a job is given", () => {
    render(<JobDetail job={job} />)
    expect(selectShown(), "'Select a job' is only for job === null").toBe(false)
  })

  it('renders a job without text (text is optional)', () => {
    render(<JobDetail job={{ id: 'x', title: 'Platform Engineer', company: 'Cobalt Ops' }} />)
    expect(screen.getByRole('heading', { name: 'Platform Engineer' })).toBeTruthy()
    expect(document.body.textContent, 'render the company even without text').toContain('Cobalt Ops')
  })

  it('follows the job prop (state lives in the parent)', () => {
    const { rerender } = render(<JobDetail job={job} />)
    rerender(<JobDetail job={other} />)
    expect(screen.getByRole('heading', { name: other.title }), 'a new job prop must replace the old one').toBeTruthy()
    expect(screen.queryAllByRole('heading', { name: job.title }), 'the previous job must disappear').toEqual([])
    rerender(<JobDetail job={null} />)
    expect(selectShown(), "back to 'Select a job' when the job prop becomes null").toBe(true)
  })
})
