import { describe, it, expect, vi, beforeEach } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

import { AccountWallet } from '@/app/client/profile/components/account-wallet'

const { wallet } = vi.hoisted(() => ({
  wallet: { current: { coin: 120000, points: 340, giftCards: 2 as number | undefined } },
}))

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) =>
      opts && 'count' in opts ? `${key}(${opts.count})` : key,
    i18n: { language: 'vi' },
  }),
}))

vi.mock('@/hooks', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/hooks')>()),
  useAccountWallet: () => wallet.current,
}))

vi.mock('@/stores', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/stores')>()),
  useUserStore: () => ({ userInfo: { slug: 'u1' } }),
}))

const renderWallet = (layout: 'rows' | 'tiles' = 'rows') =>
  render(
    <MemoryRouter>
      <AccountWallet layout={layout} />
    </MemoryRouter>,
  )

describe('AccountWallet', () => {
  beforeEach(() => {
    localStorage.clear()
    wallet.current = { coin: 120000, points: 340, giftCards: 2 }
  })

  it('rows show coin, points and gift cards linking to their pages', () => {
    renderWallet('rows')
    const links = screen.getAllByRole('link')
    expect(links.map((a) => a.getAttribute('href'))).toEqual([
      '/profile/coin',
      '/profile/loyalty-point',
      '/profile/gift-card',
    ])
    expect(within(links[0]).getByText(/120\.000/)).toBeInTheDocument()
    expect(within(links[1]).getByText(/340/)).toBeInTheDocument()
    expect(within(links[2]).getByText('profile.account.wallet.giftCardCount(2)')).toBeInTheDocument()
  })

  it('hiding the balance masks the numbers', () => {
    renderWallet('rows')
    fireEvent.click(screen.getByRole('button', { name: 'profile.account.wallet.hide' }))
    expect(screen.queryByText(/120\.000/)).not.toBeInTheDocument()
    expect(screen.getAllByText('••••••').length).toBeGreaterThanOrEqual(2)
    expect(screen.getByRole('button', { name: 'profile.account.wallet.show' })).toBeInTheDocument()
  })

  it('gift cards without a count show only the label', () => {
    wallet.current = { coin: 0, points: 0, giftCards: undefined }
    renderWallet('rows')
    expect(document.body.textContent).not.toMatch(/undefined/)
    expect(screen.queryByText(/giftCardCount/)).not.toBeInTheDocument()
    expect(screen.getByText('profile.account.wallet.giftCards')).toBeInTheDocument()
  })

  it('shows a dash, not 0, while the balance is loading', () => {
    wallet.current = { coin: undefined as unknown as number, points: undefined as unknown as number, giftCards: undefined }
    renderWallet('rows')
    expect(screen.queryByText('0')).not.toBeInTheDocument()
    expect(screen.getAllByText('—')).toHaveLength(2)
  })

  it('tile numbers can wrap instead of spilling into the next tile on small phones', () => {
    wallet.current = { coin: 1250000, points: 340, giftCards: 2 }
    renderWallet('tiles')
    const value = screen.getByText(/1\.250\.000/)
    expect(value.className).toContain('[overflow-wrap:anywhere]')
    expect(value.className).not.toContain('whitespace-nowrap')
  })

  it('tiles layout renders the same three links', () => {
    renderWallet('tiles')
    expect(screen.getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual([
      '/profile/coin',
      '/profile/loyalty-point',
      '/profile/gift-card',
    ])
  })
})
