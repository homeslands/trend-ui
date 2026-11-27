import { describe, it, expect, vi, afterEach } from 'vitest'
import { act, render } from '@testing-library/react'

import { useMediaQuery } from '../use-media-query'

describe('useMediaQuery', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('first render already matches', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
    const seen: boolean[] = []
    function Probe() {
      seen.push(useMediaQuery('(min-width: 1024px)'))
      return null
    }
    render(<Probe />)
    expect(seen[0]).toBe(true)
  })

  it('follows change events', () => {
    let listener: ((e: { matches: boolean }) => void) | undefined
    vi.stubGlobal('matchMedia', () => ({
      matches: true,
      addEventListener: (_: string, l: (e: { matches: boolean }) => void) => {
        listener = l
      },
      removeEventListener: vi.fn(),
    }))
    const seen: boolean[] = []
    function Probe() {
      seen.push(useMediaQuery('(min-width: 1024px)'))
      return null
    }
    render(<Probe />)
    act(() => listener?.({ matches: false }))
    expect(seen[seen.length - 1]).toBe(false)
  })

  it('no matchMedia → false', () => {
    vi.stubGlobal('matchMedia', undefined)
    const seen: boolean[] = []
    function Probe() {
      seen.push(useMediaQuery('(min-width: 1024px)'))
      return null
    }
    render(<Probe />)
    expect(seen[0]).toBe(false)
  })
})
