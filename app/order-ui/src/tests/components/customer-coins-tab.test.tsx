import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import type { ReactNode } from 'react'

import { CustomerCoinTabsContent } from '@/components/app/tabscontent'

// Bước 9.7: màn khách tự xem đọc lịch sử xu qua `useMyPointTransactions`
// (shared-user, 7.8); tổng nhận / đã dùng lấy từ `summary` của hook vì API
// thống kê của trend chỉ cho Manager trở lên; không có nút xuất (QD-T7).
const { txSpy, qrProps, emptyTx, summaryTotals, loadingAll } = vi.hoisted(() => ({
  txSpy: vi.fn(),
  qrProps: vi.fn(),
  emptyTx: { current: false },
  summaryTotals: { current: { totalEarned: 200000, totalSpent: 80000 } },
  loadingAll: { current: false },
}))

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'vi' } }),
}))
vi.mock('@/hooks', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/hooks')>()),
  useMediaQuery: () => true,
  useAccountWallet: () => ({ coin: 120000, points: 0, giftCards: 0 }),
  useMyPointTransactions: (args: unknown) => {
    txSpy(args)
    return {
      transactions: emptyTx.current ? [] : [
        { slug: 't1', type: 'out', objectType: 'order', objectSlug: 'o1', points: 20000, desc: 'Thanh toán đơn', createdAt: '2026-11-25T18:40:00' },
        { slug: 't2', type: 'in', objectType: 'gift-card', objectSlug: 'g1', points: 200000, desc: 'Nhận từ thẻ quà', createdAt: '2026-11-23T20:20:00' },
      ],
      summary: {
        ...summaryTotals.current,
        netDifference: summaryTotals.current.totalEarned - summaryTotals.current.totalSpent,
      },
      loadingAllTransactions: loadingAll.current,
      totalCount: 2, isLoading: false, isFetchingNextPage: false, isError: false, hasNextPage: false, fetchNextPage: vi.fn(),
      filters: { type: 'all', fromDate: '2026-10-28', toDate: '2026-11-26' }, updateFilters: vi.fn(), refetch: vi.fn(),
    }
  },
}))
vi.mock('@/stores', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/stores')>()),
  useUserStore: () => ({ userInfo: { slug: 'u1' } }),
}))
vi.mock('@/components/app/button', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/components/app/button')>()),
  PointQrScanButton: (p: { autoOpen?: boolean }) => {
    qrProps(p)
    return <button type="button">qr</button>
  },
}))
vi.mock('@/components/app/dialog', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/components/app/dialog')>()),
  TransactionGiftCardDetailDialog: ({ children }: { children: ReactNode }) => <>{children}</>,
}))

const renderAt = (path = '/profile/coin') =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <CustomerCoinTabsContent />
    </MemoryRouter>,
  )

describe('coins tab', () => {
  beforeEach(() => {
    txSpy.mockReset()
    summaryTotals.current = { totalEarned: 200000, totalSpent: 80000 }
    loadingAll.current = false
    localStorage.removeItem('profile-hide-balance')
    qrProps.mockReset()
  })

  it('while the totals load the balance is still shown and the totals are "—"', () => {
    loadingAll.current = true
    renderAt()
    expect(screen.getByText('profile.account.coin.balance')).toBeInTheDocument()
    expect(screen.getByText(/120[.,]000/)).toBeInTheDocument()
    expect(screen.getAllByText('—')).toHaveLength(2)
  })

  it('zero received / used shows a plain 0 (no +0 / −0)', () => {
    summaryTotals.current = { totalEarned: 0, totalSpent: 0 }
    renderAt()
    expect(screen.queryByText('+0')).not.toBeInTheDocument()
    expect(screen.queryByText('−0')).not.toBeInTheDocument()
    expect(screen.getAllByText('0')).toHaveLength(2)
  })

  it('"hide balance" also masks the numbers on this page', () => {
    localStorage.setItem('profile-hide-balance', 'true')
    renderAt()
    expect(screen.queryByText(/120[.,]000/)).not.toBeInTheDocument()
    expect(screen.queryByText(/200[.,]000/)).not.toBeInTheDocument()
    expect(screen.queryByText(/80[.,]000/)).not.toBeInTheDocument()
    expect(screen.getAllByText('••••••')).toHaveLength(3)
  })

  it('row amounts use the plural-aware unit key', () => {
    renderAt()
    expect(screen.getByText(/^−profile\.account\.wallet\.coinCount$/)).toBeInTheDocument()
  })

  it('totals come from the summary of the own history (shared-user), which stays on', () => {
    renderAt()
    expect(screen.getByText('+200.000')).toBeInTheDocument()
    expect(screen.getByText('−80.000')).toBeInTheDocument()
    expect(txSpy).toHaveBeenCalledWith(expect.not.objectContaining({ withSummary: false }))
    expect(txSpy).toHaveBeenCalledWith(expect.objectContaining({ enabled: true }))
  })

  it('rows use the icon of their kind', () => {
    renderAt()
    expect(document.querySelector('[data-icon="order"]')).not.toBeNull()
    expect(document.querySelector('[data-icon="gift"]')).not.toBeNull()
  })

  it('no export button on the self-view screen (QD-T7)', () => {
    renderAt()
    expect(screen.queryByRole('button', { name: /profile\.account\.coin\.export/ })).not.toBeInTheDocument()
  })

  it('?scan=1 opens the QR scanner right away', () => {
    renderAt('/profile/coin?scan=1')
    expect(qrProps).toHaveBeenCalledWith(expect.objectContaining({ autoOpen: true }))
  })

  it('nothing in the chosen period says so and suggests a longer period', () => {
    emptyTx.current = true
    renderAt()
    expect(screen.getByText('profile.account.common.emptyPeriod')).toBeInTheDocument()
    expect(screen.getByText('profile.account.common.emptyPeriodHint')).toBeInTheDocument()
    emptyTx.current = false
  })
})
