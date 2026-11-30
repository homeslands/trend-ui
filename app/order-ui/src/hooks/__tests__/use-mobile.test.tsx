import { describe, it, expect, vi, afterEach } from 'vitest'
import { render } from '@testing-library/react'

import { useIsMobile } from '../use-mobile'

const stubMatchMedia = () =>
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }))

describe('useIsMobile', () => {
  const originalWidth = window.innerWidth
  afterEach(() => {
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalWidth })
    vi.unstubAllGlobals()
  })

  it('reports mobile on the very first render', () => {
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 375 })
    stubMatchMedia()
    const seen: boolean[] = []
    function Probe() {
      seen.push(useIsMobile())
      return null
    }
    render(<Probe />)
    expect(seen[0]).toBe(true)
    expect(seen).not.toContain(false)
  })
})
