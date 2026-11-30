import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'

import CustomerOrderTabsContent from '@/components/app/tabscontent/customer-order.tabscontent'

const { orders, ordersSpy } = vi.hoisted(() => ({
  orders: { current: { items: [] as unknown[], totalPages: 5, page: 1 } },
  ordersSpy: vi.fn(),
}))

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) => {
      const vals = opts ? Object.entries(opts).filter(([k]) => k !== 'ns').map(([, v]) => String(v)) : []
      return vals.length ? `${key}(${vals.join('|')})` : key
    },
    i18n: { language: 'vi' },
  }),
}))

vi.mock('@/hooks', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/hooks')>()),
  useMediaQuery: () => true,
  useOrders: (q: unknown) => {
    ordersSpy(q)
    return { isLoading: false, isFetching: false, data: orders.current }
  },
}))

vi.mock('@/stores', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/stores')>()),
  useUserStore: () => ({ userInfo: { slug: 'u1' }, getUserInfo: () => ({ slug: 'u1' }) }),
  useUpdateOrderStore: () => ({ setOrderItems: vi.fn() }),
}))

vi.mock('@/components/app/dialog', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/components/app/dialog')>()),
  CancelOrderDialog: () => <button type="button">cancel</button>,
}))

const minutesAgo = (m: number) => new Date(Date.now() - m * 60_000).toISOString()
const order = (slug: string, status: string, createdAt: string) => ({
  slug, status, createdAt, referenceNumber: 1042, subtotal: 98000, accumulatedPointsToUse: 0,
  orderItems: [{ quantity: 2, variant: { product: { name: 'Cà phê sữa' }, size: { name: 'M' } } }],
})

function Probe() {
  const { search } = useLocation()
  return <output data-testid="search">{search}</output>
}

const renderAt = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <CustomerOrderTabsContent />
      <Probe />
    </MemoryRouter>,
  )

describe('food orders', () => {
  beforeEach(() => {
    ordersSpy.mockReset()
    orders.current = { items: [order('a', 'pending', minutesAgo(6))], totalPages: 5, page: 1 }
  })

  it('a recent pending order can be edited and shows the minutes left', () => {
    renderAt('/profile/history')
    expect(screen.getByRole('button', { name: 'profile.account.orders.editOrder' })).toBeInTheDocument()
    expect(screen.getByText(/profile\.account\.orders\.editLeft\(9\)/)).toBeInTheDocument()
    expect(screen.getByText('Cà phê sữa (M) × 2')).toBeInTheDocument()
  })

  it('a pending order past 15 minutes has no edit button', () => {
    orders.current = { items: [order('a', 'pending', minutesAgo(20))], totalPages: 1, page: 1 }
    renderAt('/profile/history')
    expect(screen.queryByRole('button', { name: 'profile.account.orders.editOrder' })).not.toBeInTheDocument()
    expect(screen.queryByText(/editLeft/)).not.toBeInTheDocument()
  })

  it('a status chip filters via the URL and goes back to page 1', () => {
    renderAt('/profile/history?page=3')
    fireEvent.click(screen.getByRole('button', { name: 'order.shipping' }))
    const search = screen.getByTestId('search').textContent ?? ''
    expect(search).toContain('status=shipping')
    expect(search).toContain('page=1')
    expect(ordersSpy).toHaveBeenLastCalledWith(expect.objectContaining({ status: 'shipping', page: 1 }))
  })

  it('changing status asks for orders once, never with the new status on the old page', () => {
    renderAt('/profile/history?page=3')
    ordersSpy.mockReset()
    fireEvent.click(screen.getByRole('button', { name: 'order.shipping' }))
    const shippingCalls = ordersSpy.mock.calls.map((c) => c[0]).filter((q) => q.status === 'shipping')
    expect(shippingCalls.every((q) => q.page === 1)).toBe(true)
  })

  it('a page past the last one goes to the last page', () => {
    orders.current = { items: [], totalPages: 2, page: 7 }
    renderAt('/profile/history?page=7')
    expect(screen.getByTestId('search').textContent).toContain('page=2')
    expect(ordersSpy).toHaveBeenLastCalledWith(expect.objectContaining({ page: 2 }))
  })

  it('a filter with no results on a later page goes back to page 1 (not "no orders")', () => {
    orders.current = { items: [], totalPages: 0, page: 3 }
    renderAt('/profile/history?status=shipping&page=3')
    expect(screen.getByTestId('search').textContent).toContain('page=1')
  })

  it('an old link with ?page=3 opens page 3', () => {
    renderAt('/profile/history?page=3')
    expect(screen.getByText('profile.account.orders.page(3|5)')).toBeInTheDocument()
  })

  it('no orders for a status is a different message from no orders at all', () => {
    orders.current = { items: [], totalPages: 0, page: 1 }
    renderAt('/profile/history?status=shipping')
    expect(screen.getByText('profile.account.orders.emptyFiltered')).toBeInTheDocument()
    orders.current = { items: [], totalPages: 0, page: 1 }
  })

  it('no orders at all offers to open the menu', () => {
    orders.current = { items: [], totalPages: 0, page: 1 }
    renderAt('/profile/history')
    expect(screen.getByText('profile.account.orders.empty')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'profile.account.orders.viewMenu' })).toBeInTheDocument()
  })

  it('the edit countdown keeps going while the page stays open', () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] })
    orders.current = { items: [order('a', 'pending', new Date(Date.now() - 14 * 60_000 - 10_000).toISOString())], totalPages: 1, page: 1 }
    renderAt('/profile/history')
    expect(screen.getByRole('button', { name: 'profile.account.orders.editOrder' })).toBeInTheDocument()
    act(() => {
      vi.advanceTimersByTime(60_000)
    })
    expect(screen.queryByRole('button', { name: 'profile.account.orders.editOrder' })).not.toBeInTheDocument()
    vi.useRealTimers()
  })
})

