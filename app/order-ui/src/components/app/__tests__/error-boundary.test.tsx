import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { ErrorBoundary } from '../error-boundary'

const Boom = () => {
  throw new Error('boom')
}

describe('ErrorBoundary', () => {
  const originalLocation = window.location
  const reloadSpy = vi.fn()

  beforeEach(() => {
    localStorage.clear()
    reloadSpy.mockClear()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    Object.defineProperty(window, 'location', {
      value: { ...originalLocation, reload: reloadSpy },
      writable: true,
      configurable: true,
    })
  })

  afterEach(() => {
    vi.restoreAllMocks()
    Object.defineProperty(window, 'location', {
      value: originalLocation,
      writable: true,
      configurable: true,
    })
    localStorage.clear()
  })

  it('crash không xoá auth-storage; bấm "Tải lại ứng dụng" giữ auth, xoá phần còn lại', async () => {
    localStorage.setItem('auth-storage', '{"state":{"token":"t"}}')
    localStorage.setItem('user-info', '{"state":{}}')
    localStorage.setItem('server-clock-offset', '-300000')
    localStorage.setItem('cart', 'x')

    render(
      <ErrorBoundary>
        <Boom />
      </ErrorBoundary>,
    )

    expect(localStorage.getItem('auth-storage')).not.toBeNull()
    expect(localStorage.getItem('user-info')).not.toBeNull()

    await userEvent.click(
      screen.getByRole('button', { name: 'Tải lại ứng dụng' }),
    )

    expect(localStorage.getItem('auth-storage')).not.toBeNull()
    expect(localStorage.getItem('user-info')).not.toBeNull()
    expect(localStorage.getItem('server-clock-offset')).toBe('-300000')
    expect(localStorage.getItem('cart')).toBeNull()
    expect(reloadSpy).toHaveBeenCalled()
  })
})
