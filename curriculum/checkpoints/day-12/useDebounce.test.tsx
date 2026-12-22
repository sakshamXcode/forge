// Forge checkpoint - Day 12: src/hooks/useDebounce.ts
// Copied by Forge into frontend/src/__forge__/day-12/ and run with: vitest run --environment jsdom
// Uses fake timers - nothing actually waits.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, renderHook } from '@testing-library/react'
import * as useDebounceModule from '../../hooks/useDebounce'

type UseDebounce = <T>(value: T, delay: number) => T

const hooks = useDebounceModule as unknown as Record<string, unknown>
const useDebounce = (hooks.useDebounce ?? hooks.default) as UseDebounce

function setup<T>(value: T, delay = 300) {
  return renderHook((props: { value: T; delay: number }) => useDebounce(props.value, props.delay), {
    initialProps: { value, delay },
  })
}
const advance = (ms: number) => act(() => { vi.advanceTimersByTime(ms) })

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('useDebounce (day 12)', () => {
  it('is exported from src/hooks/useDebounce.ts', () => {
    expect(typeof hooks.useDebounce, 'add: export function useDebounce<T>(value: T, delay: number): T').toBe('function')
  })

  it('returns the initial value straight away', () => {
    const { result } = setup('react')
    expect(result.current, 'the first render returns the value it was given').toBe('react')
  })

  it('keeps the old value until the delay has passed', () => {
    const { result, rerender } = setup('r')
    rerender({ value: 're', delay: 300 })
    expect(result.current, 'a new value must not show up immediately').toBe('r')
    advance(299)
    expect(result.current, 'still the old value at 299 ms').toBe('r')
    advance(1)
    expect(result.current, 'the new value appears once 300 ms have passed').toBe('re')
  })

  it('restarts the timer on every change (clears the previous timer)', () => {
    const { result, rerender } = setup('r')
    rerender({ value: 're', delay: 300 })
    advance(200)
    rerender({ value: 'rea', delay: 300 })
    advance(200)
    expect(result.current, "'re' must never appear - clear the previous timer in the effect cleanup").toBe('r')
    advance(100)
    expect(result.current, 'the latest value appears 300 ms after the LAST change').toBe('rea')
  })

  it('uses the delay argument', () => {
    const { result, rerender } = setup('a', 1000)
    rerender({ value: 'b', delay: 1000 })
    advance(999)
    expect(result.current, 'delay=1000 means nothing changes before 1000 ms').toBe('a')
    advance(1)
    expect(result.current).toBe('b')
  })

  it('works for any type (generic T)', () => {
    const first = { skill: 'python' }
    const second = { skill: 'react' }
    const { result, rerender } = setup(first, 50)
    rerender({ value: second, delay: 50 })
    advance(50)
    expect(result.current, 'return the same object you were given (no copies)').toBe(second)
    const numbers = setup(1, 50)
    numbers.rerender({ value: 2, delay: 50 })
    advance(50)
    expect(numbers.result.current).toBe(2)
  })
})
