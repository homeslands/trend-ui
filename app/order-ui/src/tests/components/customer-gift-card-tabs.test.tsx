import { describe, it, expect, vi, beforeEach } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'

import { CustomerGiftCardTabsContent } from '@/components/app/tabscontent/customer-gift-card-tabs-content'
import { CustomerGiftCardOrderTabsContent } from '@/components/app/tabscontent/customer-gift-card-order-tabs-content'
import { showToast } from '@/utils'

const { navigate } = vi.hoisted(() => ({ navigate: vi.fn() }))

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, opts?: { ns?: string }) => (opts?.ns ? `${opts.ns}:${key}` : key),
    i18n: { language: 'vi' },
  }),
}))

vi.mock('react-router-dom', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react-router-dom')>()),
  useNavigate: () => navigate,
}))

vi.mock('@/utils', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/utils')>()),
  showToast: vi.fn(),
}))

const infinite = { totalCount: 1, isLoading: false, isFetchingNextPage: false, isError: false,
  hasNextPage: false, fetchNextPage: vi.fn(), filters: {}, updateFilters: vi.fn(), clearFilters: vi.fn(),
  hasActiveFilters: false, refetch: vi.fn() }

const { giftCardsHook, cards, ownedCount } = vi.hoisted(() => ({
  giftCardsHook: vi.fn(),
  ownedCount: { current: 3 as number | undefined },
  cards: {
    current: [{ slug: 'g1', code: 'TRND-8K2F-91QX', serial: 'S1', cardName: 'Thẻ 200k',
      cardPoints: 200000, status: 'available', usedAt: null, expiredAt: null, createdAt: '2026-11-23T13:00:00Z',
      cardOrder: { cardImage: null, cardTitle: 'Thẻ 200k' } }] as unknown[],
  },
}))
vi.mock('@/hooks/use-gift-card', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/hooks/use-gift-card')>()),
  useGetUserGiftCardsInfinite: (args: unknown) => {
    giftCardsHook(args)
    return { ...infinite, filters: { status: 'available' }, giftCards: cards.current }
  },
}))

vi.mock('@/hooks', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/hooks')>()),
  useIsMobile: () => false,
  useGiftCardCount: () => ownedCount.current,
  useCancelCardOrder: () => ({ mutate: vi.fn() }),
  useGetCardOrdersInfinite: () => ({
    ...infinite,
    cardOrders: [{ slug: 'co1', code: 'GC-2311-0021', status: 'pending', quantity: 1, totalAmount: 200000,
      cardPoint: 200000, cardTitle: 'Thẻ 200k', createdAt: '2026-11-23T13:15:00Z', receipients: [] }],
  }),
}))

// sheet giả: chỉ hiện khi được mở
vi.mock('@/components/app/tabscontent/gift-card-order-details-sheet', () => ({
  GiftCardOrderDetailsSheet: ({ isOpen }: { isOpen: boolean }) =>
    isOpen ? <div data-testid="order-sheet" /> : null,
}))

class IO { observe() {} disconnect() {} unobserve() {} }

const wrap = (ui: ReactNode) => (
  <QueryClientProvider client={new QueryClient()}>
    <MemoryRouter>{ui}</MemoryRouter>
  </QueryClientProvider>
)

describe('gift card tab', () => {
  const writeText = vi.fn()
  beforeEach(() => {
    vi.stubGlobal('IntersectionObserver', IO)
    Object.assign(navigator, { clipboard: { writeText } })
    writeText.mockReset()
    vi.mocked(showToast).mockReset()
  })

  it('shows the gift card code', () => {
    render(wrap(<CustomerGiftCardTabsContent />))
    expect(screen.getByText('TRND-8K2F-91QX')).toBeInTheDocument()
  })

  it('copies only the code and confirms', async () => {
    writeText.mockResolvedValue(undefined)
    render(wrap(<CustomerGiftCardTabsContent />))
    fireEvent.click(screen.getByRole('button', { name: 'profile.giftCard.copyCode' }))
    await waitFor(() => expect(showToast).toHaveBeenCalledWith('toast:toast.copyCodeSuccess'))
    expect(writeText).toHaveBeenCalledWith('TRND-8K2F-91QX')
  })

  it('clipboard refused → no success toast, no crash', async () => {
    writeText.mockRejectedValue(new Error('denied'))
    render(wrap(<CustomerGiftCardTabsContent />))
    fireEvent.click(screen.getByRole('button', { name: 'profile.giftCard.copyCode' }))
    await waitFor(() => expect(writeText).toHaveBeenCalled())
    await new Promise((r) => setTimeout(r, 0))
    expect(showToast).not.toHaveBeenCalled()
  })
})

describe('gift cards — redesign', () => {
  beforeEach(() => {
    vi.stubGlobal('IntersectionObserver', IO)
    giftCardsHook.mockClear()
  })

  it('starts on cards that can still be used', () => {
    render(wrap(<CustomerGiftCardTabsContent />))
    expect(giftCardsHook).toHaveBeenCalledWith(expect.objectContaining({ initialStatus: 'available' }))
  })

  it('a used card shows its status and is dimmed', () => {
    const before = cards.current
    cards.current = [{ ...(before[0] as object), slug: 'g2', status: 'used', usedAt: '2026-11-24T10:00:00Z' }]
    render(wrap(<CustomerGiftCardTabsContent />))
    expect(screen.getByText('profile.account.giftCards.statusUsed')).toBeInTheDocument()
    expect(document.querySelector('[data-dim="true"]')).not.toBeNull()
    cards.current = before
  })

  it('has cards but none usable: says so and offers to buy one', () => {
    const before = cards.current
    cards.current = []
    ownedCount.current = 3
    render(wrap(<CustomerGiftCardTabsContent />))
    expect(screen.getAllByRole('link', { name: /profile\.account\.giftCards\.buy/ }).length).toBeGreaterThan(0)
    expect(screen.getByText('profile.account.giftCards.emptyFiltered')).toBeInTheDocument()
    cards.current = before
  })

  it('a new customer with no cards at all gets the welcome message, not "none usable"', () => {
    const before = cards.current
    cards.current = []
    ownedCount.current = 0
    render(wrap(<CustomerGiftCardTabsContent />))
    expect(screen.queryByText('profile.account.giftCards.emptyFiltered')).not.toBeInTheDocument()
    expect(screen.getByText('profile.account.giftCards.empty')).toBeInTheDocument()
    expect(screen.getByText('profile.account.giftCards.emptyHint')).toBeInTheDocument()
    cards.current = before
    ownedCount.current = 3
  })
})

describe('gift card orders tab', () => {
  beforeEach(() => {
    vi.stubGlobal('IntersectionObserver', IO)
    navigate.mockReset()
  })

  it('"Tiếp tục thanh toán" does not open the order details sheet', () => {
    render(wrap(<CustomerGiftCardOrderTabsContent />))
    fireEvent.click(screen.getByRole('button', { name: 'giftCard.continuePayment' }))
    expect(navigate).toHaveBeenCalledWith('/gift-card/checkout/co1')
    expect(screen.queryByTestId('order-sheet')).not.toBeInTheDocument()
  })

  it('status chips filter the gift card orders', () => {
    vi.mocked(infinite.updateFilters).mockClear()
    render(wrap(<CustomerGiftCardOrderTabsContent />))
    fireEvent.click(screen.getByRole('button', { name: 'profile.cardOrder.status.completed' }))
    expect(infinite.updateFilters).toHaveBeenCalledWith({ status: 'completed' })
  })

  it('gift card orders have a "view details" button that opens the sheet', () => {
    render(wrap(<CustomerGiftCardOrderTabsContent />))
    fireEvent.click(screen.getByRole('button', { name: 'profile.common.viewDetails' }))
    expect(screen.getByTestId('order-sheet')).toBeInTheDocument()
  })
})

describe('gift card tile accessibility', () => {
  beforeEach(() => vi.stubGlobal('IntersectionObserver', IO))

  it('the detail trigger is a real button and the copy button is not nested inside it', () => {
    render(wrap(<CustomerGiftCardTabsContent />))
    const copy = screen.getByRole('button', { name: 'profile.giftCard.copyCode' })
    expect(copy.parentElement?.closest('button')).toBeNull()
    expect(document.querySelector('[role="button"][tabindex]')).toBeNull()
  })
})

