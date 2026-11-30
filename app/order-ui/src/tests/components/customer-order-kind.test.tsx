import { describe, it, expect, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'

import CustomerOrderTabs from '@/components/app/tabs/customer-order.tabs'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'vi' } }),
}))
vi.mock('@/hooks', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/hooks')>()),
  useMediaQuery: () => true,
}))
vi.mock('@/components/app/tabscontent/customer-order.tabscontent', () => ({ default: () => <p>food orders</p> }))
vi.mock('@/components/app/tabscontent/customer-gift-card-order-tabs-content', () => ({
  CustomerGiftCardOrderTabsContent: () => <p>gift card orders</p>,
}))

function Probe() {
  return <output data-testid="search">{useLocation().search}</output>
}

describe('order kind switch', () => {
  it('?kind=gift-card shows gift card orders', () => {
    render(
      <MemoryRouter initialEntries={['/profile/history?kind=gift-card']}>
        <CustomerOrderTabs />
      </MemoryRouter>,
    )
    expect(screen.getByText('gift card orders')).toBeInTheDocument()
  })

  it('switching writes the kind to the URL', () => {
    render(
      <MemoryRouter initialEntries={['/profile/history']}>
        <CustomerOrderTabs />
        <Probe />
      </MemoryRouter>,
    )
    expect(screen.getByText('food orders')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'profile.account.orders.kindGiftCard' }))
    expect(screen.getByTestId('search').textContent).toContain('kind=gift-card')
    expect(screen.getByText('gift card orders')).toBeInTheDocument()
  })
})
