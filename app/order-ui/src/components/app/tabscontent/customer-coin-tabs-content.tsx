import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import moment from 'moment'
import { Coins } from 'lucide-react'

import {
  AccountPageHeader,
  AccountSection,
  EmptyState,
  ErrorState,
  FilterBar,
  FilterChips,
  ListSkeleton,
  PeriodFilter,
  SummaryStats,
  TransactionGroup,
  TransactionRow,
  type TransactionIcon,
} from '@/components/app/account'
import { PointQrScanButton } from '@/components/app/button'
import { TransactionGiftCardDetailDialog } from '@/components/app/dialog'
import { PointTransactionType } from '@/constants'
import {
  DESKTOP_ACCOUNT_QUERY,
  BALANCE_MASK,
  useAccountWallet,
  useHideBalance,
  useMediaQuery,
  useMyPointTransactions,
} from '@/hooks'
import { useUserStore } from '@/stores'
import { IPointTransaction } from '@/types'
import {
  detectPeriod,
  formatPoints,
  getPeriodRange,
  getPointTransactionIconKind,
  groupByMonth,
} from '@/utils'

const TYPES = [PointTransactionType.ALL, PointTransactionType.IN, PointTransactionType.OUT]

/** Xu: quét QR trả bằng xu, tổng nhận / đã dùng, lịch sử theo tháng */
export function CustomerCoinTabsContent() {
  const { t } = useTranslation(['profile'])
  const isDesktop = useMediaQuery(DESKTOP_ACCOUNT_QUERY)
  const { userInfo } = useUserStore()
  const [searchParams, setSearchParams] = useSearchParams()
  const [autoScan] = useState(() => searchParams.get('scan') === '1')
  const sentinelRef = useRef<HTMLDivElement | null>(null)

  // "Quét lại" từ trang trả bằng QR → mở máy quét một lần rồi bỏ tham số
  useEffect(() => {
    if (!autoScan) return
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        next.delete('scan')
        return next
      },
      { replace: true },
    )
  }, [autoScan, setSearchParams])

  const { coin } = useAccountWallet(userInfo?.slug)
  const [hidden] = useHideBalance()
  const {
    transactions,
    isLoading,
    isFetchingNextPage,
    isError,
    hasNextPage,
    fetchNextPage,
    filters,
    updateFilters,
    refetch,
    summary,
    loadingAllTransactions,
  } = useMyPointTransactions({
    pageSize: 10,
    initialRange: getPeriodRange('30d'),
    enabled: !!userInfo,
  })
  const range = { fromDate: filters.fromDate ?? '', toDate: filters.toDate ?? '' }
  // Bước 9.7: lịch sử xu của chính khách đọc từ shared-user (7.8). API thống kê
  // của trend (/point-transaction/analysis) chỉ cho Manager trở lên, nên tổng
  // nhận / đã dùng tính từ toàn bộ giao dịch trong kỳ (summary của hook).
  const totals = loadingAllTransactions ? undefined : summary

  useEffect(() => {
    const el = sentinelRef.current
    if (!el || !hasNextPage) return
    const observer = new IntersectionObserver((entries) => {
      if (entries[0]?.isIntersecting && !isFetchingNextPage) fetchNextPage()
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [hasNextPage, isFetchingNextPage, fetchNextPage])

  // "1 xu" / "1 coin", "2 coins": đơn vị theo số ít / số nhiều
  const amountText = (value: number) =>
    t('profile.account.wallet.coinCount', { count: Math.abs(value), amount: formatPoints(Math.abs(value)) })
  const iconOf = (tx: IPointTransaction): TransactionIcon => {
    const kind = getPointTransactionIconKind(tx.objectType)
    if (kind !== 'other') return kind
    return tx.type === PointTransactionType.IN ? 'in' : 'out'
  }
  const typeLabel = (v: PointTransactionType) =>
    v === PointTransactionType.IN
      ? t('profile.account.coin.typeIn')
      : v === PointTransactionType.OUT
        ? t('profile.account.coin.typeOut')
        : t('profile.account.common.all')

  // tổng nhận / đã dùng: chưa có → "—", bằng 0 → "0" (không "+0" / "−0"), đang ẩn số dư → che
  const totalText = (value: number | undefined, sign: '+' | '−') =>
    value === undefined ? '—' : hidden ? BALANCE_MASK : value === 0 ? '0' : `${sign}${formatPoints(value)}`

  return (
    <div className="flex flex-col gap-3">
      <AccountPageHeader
        title={t('profile.account.menu.coin')}
        description={t('profile.account.coin.description')}
        // Bước 9.7 (QD-T7): không có nút xuất ở màn khách tự xem
        actions={isDesktop ? <PointQrScanButton className="w-auto" autoOpen={autoScan} /> : undefined}
      />
      {!isDesktop && <PointQrScanButton className="h-12 rounded-xl text-[15px] font-semibold" autoOpen={autoScan} />}

      <SummaryStats
        items={[
          { label: t('profile.account.coin.balance'), value: hidden ? BALANCE_MASK : coin === undefined ? '—' : formatPoints(coin) },
          {
            label: t('profile.account.coin.earned'),
            value: totalText(totals?.totalEarned, '+'),
            tone: !hidden && totals?.totalEarned ? 'plus' : undefined,
          },
          { label: t('profile.account.coin.spent'), value: totalText(totals?.totalSpent, '−') },
        ]}
      />

      <FilterBar
        period={
          <PeriodFilter
            period={detectPeriod(range)}
            range={range}
            onChange={(_, r) => updateFilters({ fromDate: r.fromDate, toDate: r.toDate })}
          />
        }
      >
        <FilterChips
          inline
          ariaLabel={t('profile.transactionType')}
          value={filters.type ?? PointTransactionType.ALL}
          onChange={(type) => updateFilters({ type: type as PointTransactionType })}
          options={TYPES.map((v) => ({ value: v, label: typeLabel(v) }))}
        />
      </FilterBar>

      <AccountSection>
        {isLoading ? (
          <ListSkeleton />
        ) : isError ? (
          <ErrorState message={t('profile.account.common.loadError')} onRetry={() => refetch()} />
        ) : transactions.length === 0 ? (
          <EmptyState
            icon={<Coins className="h-5 w-5" />}
            title={filters.type === PointTransactionType.ALL ? t('profile.account.common.emptyPeriod') : t('profile.account.coin.emptyFiltered')}
            hint={t('profile.account.common.emptyPeriodHint')}
          />
        ) : (
          <>
            {groupByMonth(transactions, (tx) => tx.createdAt ?? '').map((group) => (
              <TransactionGroup key={group.key} label={t('profile.account.month', { month: group.month })}>
                {group.items.map((tx) => (
                  <TransactionGiftCardDetailDialog
                    key={tx.slug}
                    transaction={tx}
                  >
                    <TransactionRow
                      icon={iconOf(tx)}
                      title={tx.desc || typeLabel(tx.type as PointTransactionType)}
                      subtitle={moment(tx.createdAt).format('HH:mm DD/MM/YYYY')}
                      amount={amountText(tx.points)}
                      positive={tx.type === PointTransactionType.IN}
                    />
                  </TransactionGiftCardDetailDialog>
                ))}
              </TransactionGroup>
            ))}
            {hasNextPage && <div ref={sentinelRef} className="h-px" aria-hidden="true" />}
            {isFetchingNextPage && <ListSkeleton rows={1} />}
          </>
        )}
      </AccountSection>
    </div>
  )
}
