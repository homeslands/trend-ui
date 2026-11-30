import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useQueryClient } from '@tanstack/react-query'
import moment from 'moment'
import { Gift } from 'lucide-react'

import { Button } from '@/components/ui'
import {
  AccountSection,
  EmptyState,
  ErrorState,
  FilterBar,
  FilterChips,
  ListSkeleton,
  OrderCard,
  PeriodFilter,
  type PillTone,
} from '@/components/app/account'
import { CancelGiftCardOrderDialog } from '../dialog'
import { GiftCardOrderDetailsSheet } from './gift-card-order-details-sheet'
import { CardOrderStatus } from '@/constants'
import { useCancelCardOrder, useGetCardOrdersInfinite } from '@/hooks'
import { ICardOrderResponse } from '@/types'
import { detectPeriod, formatCurrency, getPeriodRange, showToast } from '@/utils'

const STATUS_TONE: Record<string, PillTone> = {
  [CardOrderStatus.PENDING]: 'warn',
  [CardOrderStatus.COMPLETED]: 'ok',
  [CardOrderStatus.FAILED]: 'danger',
  [CardOrderStatus.CANCELLED]: 'mute',
}
// khoá dịch của trạng thái (FAILED = 'fail' nhưng khoá là 'failed')
const STATUS_KEY: Record<string, string> = {
  [CardOrderStatus.ALL]: 'all',
  [CardOrderStatus.PENDING]: 'pending',
  [CardOrderStatus.COMPLETED]: 'completed',
  [CardOrderStatus.FAILED]: 'failed',
  [CardOrderStatus.CANCELLED]: 'cancelled',
}
const STATUSES = [
  CardOrderStatus.ALL,
  CardOrderStatus.PENDING,
  CardOrderStatus.COMPLETED,
  CardOrderStatus.FAILED,
  CardOrderStatus.CANCELLED,
]

/** Đơn mua thẻ quà: cùng kiểu thẻ đơn với đơn món; bấm thẻ mở chi tiết */
export function CustomerGiftCardOrderTabsContent() {
  const { t } = useTranslation(['profile'])
  const { t: tGC } = useTranslation(['giftCard'])
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { mutate: cancelOrder } = useCancelCardOrder()
  const [selected, setSelected] = useState<ICardOrderResponse | null>(null)
  const [isSheetOpen, setIsSheetOpen] = useState(false)
  const sentinelRef = useRef<HTMLDivElement | null>(null)

  const { cardOrders, isLoading, isFetchingNextPage, isError, hasNextPage, fetchNextPage, filters, updateFilters, refetch } =
    useGetCardOrdersInfinite({ pageSize: 10, initialRange: getPeriodRange('30d') })

  const range = { fromDate: filters.fromDate ?? '', toDate: filters.toDate ?? '' }
  const period = detectPeriod(range)

  // tải thêm khi cuộn tới cuối danh sách
  useEffect(() => {
    const el = sentinelRef.current
    if (!el || !hasNextPage) return
    const observer = new IntersectionObserver((entries) => {
      if (entries[0]?.isIntersecting && !isFetchingNextPage) fetchNextPage()
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [hasNextPage, isFetchingNextPage, fetchNextPage])

  const handleCancel = (order: ICardOrderResponse) => {
    cancelOrder(order.slug, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: ['cardOrdersInfinite'] })
        showToast(tGC('giftCard.cardOrder.cancelSuccessful'))
      },
    })
  }

  const openDetails = (order: ICardOrderResponse) => {
    setSelected(order)
    setIsSheetOpen(true)
  }

  const statusLabel = (s: string) => t(`profile.cardOrder.status.${STATUS_KEY[s] ?? s}`)
  const isFiltered = filters.status !== CardOrderStatus.ALL

  return (
    <div className="flex flex-col gap-3">
      <FilterBar
        period={
          <PeriodFilter
            period={period}
            range={range}
            onChange={(_, r) => updateFilters({ fromDate: r.fromDate, toDate: r.toDate })}
          />
        }
      >
        <FilterChips
          inline
          ariaLabel={t('profile.cardOrder.status.label')}
          value={filters.status}
          onChange={(status) => updateFilters({ status })}
          options={STATUSES.map((s) => ({ value: s, label: statusLabel(s) }))}
        />
      </FilterBar>

      <AccountSection>
        {isLoading ? (
          <ListSkeleton rows={3} />
        ) : isError ? (
          <ErrorState message={t('profile.account.common.loadError')} onRetry={() => refetch()} />
        ) : cardOrders.length === 0 ? (
          <EmptyState
            icon={<Gift className="h-5 w-5" />}
            title={isFiltered ? t('profile.account.orders.emptyFiltered') : t('profile.account.common.emptyPeriod')}
            hint={t('profile.account.common.emptyPeriodHint')}
          />
        ) : (
          <>
            {cardOrders.map((order) => (
              <OrderCard
                key={order.slug}
                onClick={() => openDetails(order)}
                code={`#${order.code}`}
                statusTone={STATUS_TONE[order.status] ?? 'mute'}
                statusLabel={statusLabel(order.status)}
                time={moment(order.orderDate || order.createdAt).format('HH:mm DD/MM/YYYY')}
                total={formatCurrency(order.totalAmount || 0)}
                itemsSummary={t('profile.account.orders.cardCount', { title: order.cardTitle, count: order.quantity })}
                actions={
                  <>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={(e) => {
                        e.stopPropagation()
                        openDetails(order)
                      }}
                    >
                      {t('profile.common.viewDetails')}
                    </Button>
                    {order.status === CardOrderStatus.PENDING && (
                    <>
                      <Button
                        type="button"
                        size="sm"
                        onClick={(e) => {
                          e.stopPropagation() // không mở luôn sheet chi tiết
                          navigate(`/gift-card/checkout/${order.slug}`)
                        }}
                      >
                        {tGC('giftCard.continuePayment')}
                      </Button>
                      <CancelGiftCardOrderDialog
                        onClick={(e) => e.stopPropagation()}
                        onConfirm={() => handleCancel(order)}
                        hideIcon
                        className="h-9 rounded-md border bg-card px-3 text-sm text-destructive hover:bg-destructive/10"
                      />
                    </>
                    )}
                  </>
                }
              />
            ))}
            {hasNextPage && <div ref={sentinelRef} className="h-px" aria-hidden="true" />}
            {isFetchingNextPage && <ListSkeleton rows={1} />}
          </>
        )}
      </AccountSection>

      <GiftCardOrderDetailsSheet isOpen={isSheetOpen} onOpenChange={setIsSheetOpen} cardOrder={selected} />
    </div>
  )
}
