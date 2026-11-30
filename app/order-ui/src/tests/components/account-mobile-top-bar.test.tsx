import { describe, it, expect, vi, beforeEach } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { Link, MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import * as RR from 'react-router-dom'

import { AccountMobileTopBar } from '@/app/client/profile/components/account-mobile-top-bar'

const { navCalls } = vi.hoisted(() => ({ navCalls: [] as unknown[] }))
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k, i18n: { language: 'vi' } }) }))
vi.mock('react-router-dom', async (o) => {
  const real = await o<typeof RR>()
  return {
    ...real,
    useNavigate: () => {
      const nav = real.useNavigate()
      return (...args: Parameters<typeof nav>) => {
        navCalls.push(args[0])
        return nav(...(args as [never]))
      }
    },
  }
})

const Where = () => <span data-testid="path">{useLocation().pathname}</span>
const Shell = () => (
  <>
    <AccountMobileTopBar unreadCount={0} />
    <Link to="/profile/coin">open coin</Link>
    <Where />
  </>
)
const renderAt = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/profile/*" element={<Shell />} />
      </Routes>
    </MemoryRouter>,
  )

describe('account top bar back button', () => {
  beforeEach(() => {
    navCalls.length = 0
  })

  it('opened from the overview: "‹ Tài khoản" goes back in history (so the phone back button does not return to the sub-page)', () => {
    renderAt('/profile')
    fireEvent.click(screen.getByText('open coin'))
    fireEvent.click(screen.getByRole('link', { name: /profile\.account\.title/ }))
    expect(navCalls).toEqual([-1])
    expect(screen.getByTestId('path').textContent).toBe('/profile')
  })

  it('opened directly (link from elsewhere): goes to the overview normally', () => {
    renderAt('/profile/coin')
    fireEvent.click(screen.getByRole('link', { name: /profile\.account\.title/ }))
    expect(navCalls).not.toContain(-1)
    expect(screen.getByTestId('path').textContent).toBe('/profile')
  })
})

describe('account top bar bell', () => {
  it('is only for phones (from 768px the app header already has a bell)', () => {
    renderAt('/profile')
    expect(screen.getByRole('link', { name: 'profile.account.menu.notifications' })).toHaveClass('md:hidden')
  })
})
