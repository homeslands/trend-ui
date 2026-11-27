import { describe, it, expect, vi, beforeEach } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import type { ReactNode } from 'react'

import { CustomerCoinTabsContent } from '@/components/app/tabscontent'
import { showErrorToastMessage, showToast } from '@/utils'

const { txSpy, exportAll, qrProps, emptyTx, analysisError, analysisRefetch, analysisTotals } = vi.hoisted(() => ({
  txSpy: vi.fn(),
  exportAll: vi.fn(),
  qrProps: vi.fn(),
  emptyTx: { current: false },
  analysisError: { current: false },
  analysisTotals: { current: { totalEarned: 200000, totalSpent: 80000 } },
  analysisRefetch: vi.fn(),
}))

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'vi' } }),
}))
vi.mock('@/utils', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/utils')>()),
  showToast: vi.fn(),
  showErrorToastMessage: vi.fn(),
}))
vi.mock('@/hooks', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/hooks')>()),
  useMediaQuery: () => true,
  useAccountWallet: () => ({ coin: 120000, points: 0, giftCards: 0 }),
  useAnalyzePointTransactions: () =>
    analysisError.current
      ? { data: undefined, isError: true, refetch: analysisRefetch }
      : { data: { result: analysisTotals.current }, isError: false, refetch: analysisRefetch },
  usePointTransactions: (args: unknown) => {
    txSpy(args)
    return {
      transactions: emptyTx.current ? [] : [
        { slug: 't1', type: 'out', objectType: 'order', objectSlug: 'o1', points: 20000, desc: 'Thanh toán đơn', createdAt: '2026-11-25T18:40:00' },
        { slug: 't2', type: 'in', objectType: 'gift-card', objectSlug: 'g1', points: 200000, desc: 'Nhận từ thẻ quà', createdAt: '2026-11-23T20:20:00' },
      ],
      totalCount: 2, isLoading: false, isFetchingNextPage: false, isError: false, hasNextPage: false, fetchNextPage: vi.fn(),
      filters: { type: 'all', fromDate: '2026-10-28', toDate: '2026-11-26' }, updateFilters: vi.fn(), refetch: vi.fn(),
      exportAll, exportTransaction: vi.fn(), isExportingAll: false, exportingTransactionSlug: null,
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
    analysisError.current = false
    analysisTotals.current = { totalEarned: 200000, totalSpent: 80000 }
    localStorage.removeItem('profile-hide-balance')
    analysisRefetch.mockReset()
    exportAll.mockReset()
    qrProps.mockReset()
    vi.mocked(showToast).mockReset()
    vi.mocked(showErrorToastMessage).mockReset()
  })

  it('when the totals fail to load the balance is still shown, with a retry', () => {
    analysisError.current = true
    renderAt()
    expect(screen.getByText('profile.account.coin.balance')).toBeInTheDocument()
    expect(screen.getByText(/120[.,]000/)).toBeInTheDocument()
    expect(screen.getByText('profile.account.coin.statsError')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'profile.account.common.retry' }))
    expect(analysisRefetch).toHaveBeenCalled()
  })

  it('zero received / used shows a plain 0 (no +0 / −0)', () => {
    analysisTotals.current = { totalEarned: 0, totalSpent: 0 }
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

  it('totals come from the analysis endpoint, not from loading every transaction', () => {
    renderAt()
    expect(screen.getByText('+200.000')).toBeInTheDocument()
    expect(screen.getByText('−80.000')).toBeInTheDocument()
    expect(txSpy).toHaveBeenCalledWith(expect.objectContaining({ withSummary: false }))
  })

  it('rows use the icon of their kind', () => {
    renderAt()
    expect(document.querySelector('[data-icon="order"]')).not.toBeNull()
    expect(document.querySelector('[data-icon="gift"]')).not.toBeNull()
  })

  it('a failed export says so and the button does not stay stuck', async () => {
    exportAll.mockRejectedValue(new Error('x'))
    renderAt()
    fireEvent.click(screen.getByRole('button', { name: /profile\.account\.coin\.export$/ }))
    await waitFor(() => expect(showErrorToastMessage).toHaveBeenCalledWith('toast.exportPointTransactionsFailed'))
    expect(screen.getByRole('button', { name: /profile\.account\.coin\.export$/ })).toBeEnabled()
  })

  it('a successful export confirms', async () => {
    exportAll.mockResolvedValue(undefined)
    renderAt()
    fireEvent.click(screen.getByRole('button', { name: /profile\.account\.coin\.export$/ }))
    await waitFor(() => expect(showToast).toHaveBeenCalledWith('profile.account.coin.exported'))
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

