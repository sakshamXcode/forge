// Forge checkpoint - Day 8: src/components/SkillFilter.tsx
// Copied by Forge into frontend/src/__forge__/day-08/ and run with: vitest run --environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useState, type ComponentType } from 'react'
import * as SkillFilterModule from '../../components/SkillFilter'

type Props = { value: string; onChange: (value: string) => void }

const mod = SkillFilterModule as unknown as Record<string, unknown>
const SkillFilter = (mod.default ?? mod.SkillFilter) as ComponentType<Props>

const input = () => screen.getByLabelText(/^\s*filter by skill\s*$/i) as HTMLInputElement

afterEach(cleanup)

describe('SkillFilter (day 8)', () => {
  it('is the default export of src/components/SkillFilter.tsx', () => {
    expect(typeof mod.default, 'add: export default function SkillFilter({ value, onChange }) { ... }').not.toBe('undefined')
  })

  it('renders an <input> labelled "Filter by skill"', () => {
    render(<SkillFilter value="" onChange={() => {}} />)
    expect(input().tagName, 'render <input aria-label="Filter by skill" ... />').toBe('INPUT')
  })

  it('shows the value prop', () => {
    render(<SkillFilter value="py" onChange={() => {}} />)
    expect(input().value, 'the input must show `value`').toBe('py')
  })

  it('calls onChange with the new text (a string, not the event)', () => {
    const onChange = vi.fn()
    render(<SkillFilter value="" onChange={onChange} />)
    fireEvent.change(input(), { target: { value: 'react' } })
    expect(onChange, 'typing must call onChange once per change').toHaveBeenCalledTimes(1)
    expect(onChange.mock.calls[0][0], 'call onChange(event.target.value)').toBe('react')
  })

  it('calls onChange on every change', () => {
    const onChange = vi.fn()
    render(<SkillFilter value="" onChange={onChange} />)
    fireEvent.change(input(), { target: { value: 'r' } })
    fireEvent.change(input(), { target: { value: 're' } })
    expect(onChange.mock.calls.map((call) => call[0]), 'onChange must fire for every change').toEqual(['r', 're'])
  })

  it('is a controlled input (its value always comes from props)', () => {
    const { rerender } = render(<SkillFilter value="py" onChange={() => {}} />)
    fireEvent.change(input(), { target: { value: 'pyt' } })
    expect(input().value, 'use value={value} (controlled), not defaultValue or internal state').toBe('py')
    rerender(<SkillFilter value="react" onChange={() => {}} />)
    expect(input().value, 'a new value prop must show up in the input').toBe('react')
  })

  it('works with state lifted into a parent', () => {
    function Parent() {
      const [skill, setSkill] = useState('')
      return (
        <div>
          <SkillFilter value={skill} onChange={setSkill} />
          <output data-testid="echo">{skill}</output>
        </div>
      )
    }
    render(<Parent />)
    fireEvent.change(input(), { target: { value: 'fastapi' } })
    expect(input().value).toBe('fastapi')
    expect(screen.getByTestId('echo').textContent, 'the parent state must receive the text').toBe('fastapi')
  })
})
