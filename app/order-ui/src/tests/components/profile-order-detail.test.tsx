import { describe, it, expect, vi, beforeEach } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'

import { OrderDetailPage, LegacyOrderRedirect } from '@/app/client/profile'
import { AccountMobileTopBar } from '@/app/client/profile/components/account-mobile-top-bar'

const { query, navigate } = vi.hoisted(() => ({
  query: { current: { isLoading: false, data: undefined as unknown } },
  navigate: vi.fn(),
}))

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) => {
      const vals = opts ? Object.entries(opts).filter(([k]) => k !== 'ns' && k !== 'defaultValue').map(([, v]) => String(v)) : []
      return vals.length ? `${key}(${vals.join('|')})` : key
    },
    i18n: { language: 'vi' },
  }),
}))
vi.mock('react-router-dom', async (o) => ({
  ...(await o<typeof import('react-router-dom')>()),
  useNavigate: () => navigate,
}))
vi.mock('@/hooks', async (o) => ({
  ...(await o<typeof import('@/hooks')>()),
  useMediaQuery: () => true,
  useOrderBySlug: () => query.current,
  useExportPublicOrderInvoice: () => ({ mutate: vi.fn() }),
}))
vi.mock('@/stores', async (o) => ({
  ...(await o<typeof import('@/stores')>()),
  useUpdateOrderStore: () => ({ setOrderItems: vi.fn() }),
}))
vi.mock('@/components/app/dialog', async (o) => ({
  ...(await o<typeof import('@/components/app/dialog')>()),
  CancelOrderDialog: ({ trigger }: { trigger?: ReactNode }) => <>{trigger}</>,
}))
vi.mock('@/components/app/payment', () => ({ PointPaymentPayer: () => null }))
vi.mock('@/app/client/public-order-detail/components', () => ({ InvoiceTemplate: () => <p>invoice</p> }))

const order = (over: Record<string, unknown> = {}) => ({
  slug: 'o1', referenceNumber: 1042, status: 'pending', type: 'take-out', timeLeftTakeOut: 15,
  createdAt: new Date(Date.now() - 6 * 60_000).toISOString(), subtotal: 98000, deliveryFee: 0, accumulatedPointsToUse: 0, loss: 0,
  description: '', voucher: null, payment: null,
  owner: { slug: 'u1', firstName: 'Minh Anh', lastName: 'Nguyễn', phonenumber: '0901234567' },
  orderItems: [{ slug: 'i1', quantity: 2, note: 'ít đá', variant: { price: 29000, product: { slug: 'p1', name: 'Cà phê sữa', image: 'a.png' }, size: { name: 'm' } } }],
  ...over,
})

function Probe() {
  const l = useLocation()
  return <output data-testid="loc">{l.pathname + l.search}</output>
}

const renderDetail = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={['/profile/history/o1']}>
        <Routes>
          <Route path="/profile/history/:slug" element={<OrderDetailPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )

describe('order detail inside the account area', () => {
  beforeEach(() => navigate.mockReset())

  it('loading shows a status, not "not found"', () => {
    query.current = { isLoading: true, data: undefined }
    renderDetail()
    expect(screen.getByRole('status')).toBeInTheDocument()
    expect(screen.queryByText('profile.account.orderDetail.notFound')).not.toBeInTheDocument()
  })

  it('unknown order says so with a way back to the order list', () => {
    query.current = { isLoading: false, data: { result: undefined } }
    renderDetail()
    expect(screen.getByText('profile.account.orderDetail.notFound')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'profile.account.orderDetail.backToOrders' })).toHaveAttribute('href', '/profile/history')
  })

  it('shows code, status, items with note, and only non-zero price rows', () => {
    query.current = { isLoading: false, data: { result: order() } }
    renderDetail()
    expect(screen.getByText(/#1042/)).toBeInTheDocument()
    expect(screen.getAllByText('order.pending').length).toBeGreaterThan(0)
    expect(screen.getByText('Cà phê sữa')).toBeInTheDocument()
    expect(screen.getByText('profile.account.orderDetail.itemNote(ít đá)')).toBeInTheDocument()
    expect(screen.queryByText('profile.account.orderDetail.deliveryFee')).not.toBeInTheDocument()
    expect(document.querySelector('textarea')).toBeNull()
  })

  it('a pending order can be paid and still edited within 15 minutes', () => {
    query.current = { isLoading: false, data: { result: order() } }
    renderDetail()
    fireEvent.click(screen.getByRole('button', { name: 'profile.account.orders.pay' }))
    expect(navigate).toHaveBeenCalledWith('/payment?order=o1')
    expect(screen.getByRole('button', { name: 'profile.account.orders.editOrder' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'order.cancelOrder' })).toBeInTheDocument()
  })

  it('a paid order opens its invoice in a dialog (no extra block in the page layout)', () => {
    query.current = { isLoading: false, data: { result: order({ status: 'paid', payment: { paymentMethod: 'cash', statusCode: 'completed' } }) } }
    renderDetail()
    expect(screen.queryByRole('button', { name: 'profile.account.orders.pay' })).not.toBeInTheDocument()
    expect(screen.queryByText('invoice')).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'profile.account.orderDetail.invoice' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /profile\.account\.orderDetail\.showInvoice/ }))
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByText('invoice')).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: /profile\.account\.orderDetail\.exportInvoice/ })).toBeInTheDocument()
    // phiếu in cần ~480px: hẹp thì cuộn ngang chứ không cắt
    const scroller = within(dialog).getByTestId('invoice-scroll')
    expect(scroller).toHaveClass('overflow-auto')
    expect(scroller.firstElementChild).toHaveClass('min-w-[480px]')
  })

  it('an unpaid order has no invoice button', () => {
    query.current = { isLoading: false, data: { result: order() } }
    renderDetail()
    expect(screen.queryByRole('button', { name: /profile\.account\.orderDetail\.showInvoice/ })).not.toBeInTheDocument()
  })

  it('payment status uses the same pill as the order status', () => {
    query.current = { isLoading: false, data: { result: order({ status: 'paid', payment: { paymentMethod: 'cash', statusCode: 'completed' } }) } }
    renderDetail()
    const pill = screen.getByText('paymentMethod.paid')
    expect(pill).toHaveAttribute('data-tone', 'ok')
  })
})

describe('old links and the top bar', () => {
  it('/history?order=o1 redirects to /profile/history/o1', () => {
    render(
      <MemoryRouter initialEntries={['/history?order=o1']}>
        <Routes>
          <Route path="/history" element={<LegacyOrderRedirect />} />
          <Route path="*" element={<Probe />} />
        </Routes>
      </MemoryRouter>,
    )
    expect(screen.getByTestId('loc').textContent).toBe('/profile/history/o1')
  })

  it('the detail page top bar goes back to the order list', () => {
    render(
      <MemoryRouter initialEntries={['/profile/history/o1']}>
        <AccountMobileTopBar unreadCount={0} />
      </MemoryRouter>,
    )
    expect(screen.getByRole('link', { name: /profile\.account\.menu\.history/ })).toHaveAttribute('href', '/profile/history')
    expect(screen.getByRole('heading', { name: 'profile.account.orderDetail.title' })).toBeInTheDocument()
  })
})
