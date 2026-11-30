import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import moment from 'moment'
import { Clock, Receipt } from 'lucide-react'

import { Button } from '@/components/ui'
import { AccountSection, EmptyState, FilterChips, ListSkeleton, OrderCard } from '@/components/app/account'
import { CancelOrderDialog } from '@/components/app/dialog'
import { ROUTE } from '@/constants'
import { useOrders } from '@/hooks'
import { useUpdateOrderStore, useUserStore } from '@/stores'
import { IOrder, OrderStatus } from '@/types'
import { formatCurrency, getEditMinutesLeft, ORDER_STATUS_TONE, summarizeOrderItems } from '@/utils'

const STATUSES = [
  OrderStatus.ALL,
  OrderStatus.PENDING,
  OrderStatus.PAID,
  OrderStatus.SHIPPING,
  OrderStatus.COMPLETED,
  OrderStatus.FAILED,
] as const
const PAGE_SIZE = 10

/** Đơn món của khách: lọc trạng thái (URL), thẻ đơn gọn, phân trang "Trang x / y" */
export default function CustomerOrderTabsContent() {
  const { t } = useTranslation(['menu'])
  const { t: tProfile } = useTranslation(['profile'])
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const { userInfo } = useUserStore()
  const { setOrderItems } = useUpdateOrderStore()
  // đồng hồ cho "Còn N phút để sửa": cập nhật mỗi 30 giây khi trang còn mở
  const [now, setNow] = useState(() => moment())
  useEffect(() => {
    const id = setInterval(() => setNow(moment()), 30_000)
    return () => clearInterval(id)
  }, [])

  const raw = searchParams.get('status')
  const status = (STATUSES as readonly string[]).includes(raw ?? '') ? (raw as OrderStatus) : OrderStatus.ALL
  // trang đọc thẳng từ URL: đổi trạng thái + về trang 1 là một lần đổi URL → một lần gọi API
  const page = Math.max(1, parseInt(searchParams.get('page') ?? '1', 10) || 1)

  const { data, isLoading } = useOrders({
    page,
    size: PAGE_SIZE,
    owner: userInfo?.slug,
    order: 'DESC',
    hasPaging: true,
    status: status === OrderStatus.ALL ? undefined : status,
  })
  const orders = data?.items ?? []
  const totalPages = data?.totalPages ?? 0

  const handlePageChange = (next: number) => {
    setSearchParams((prev) => {
      const params = new URLSearchParams(prev)
      params.set('page', String(next))
      return params
    })
  }

  // trang vượt quá số trang (link cũ, đơn ít đi) → về trang cuối; không có đơn nào → trang 1
  useEffect(() => {
    if (!data || isLoading) return
    const last = Math.max(1, totalPages)
    if (page <= last) return
    setSearchParams(
      (prev) => {
        const params = new URLSearchParams(prev)
        params.set('page', String(last))
        return params
      },
      { replace: true },
    )
  }, [data, isLoading, page, totalPages, setSearchParams])

  // đổi trạng thái → ghi URL và về trang 1 trong cùng một lần
  const handleStatusChange = (value: OrderStatus) => {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        if (value === OrderStatus.ALL) next.delete('status')
        else next.set('status', value)
        next.set('page', '1')
        return next
      },
      { replace: true },
    )
  }

  const handleUpdateOrder = (order: IOrder) => {
    setOrderItems(order)
    navigate(`${ROUTE.CLIENT_UPDATE_ORDER}/${order.slug}`)
  }

  const statusLabel = (s: OrderStatus) => (s === OrderStatus.ALL ? tProfile('profile.account.common.all') : t(`order.${s}`))

  const renderOrder = (order: IOrder) => {
    const { shown, more } = summarizeOrderItems(
      (order.orderItems ?? []).map((item) => ({
        name: item.variant?.product?.name ?? '',
        size: item.variant?.size?.name,
        quantity: item.quantity,
      })),
    )
    const minutesLeft = order.status === OrderStatus.PENDING ? getEditMinutesLeft(order.createdAt, now) : 0
    return (
      <OrderCard
        key={order.slug}
        code={`#${order.referenceNumber ?? order.slug.slice(-6)}`}
        statusTone={ORDER_STATUS_TONE[order.status] ?? 'mute'}
        statusLabel={t(`order.${order.status}`)}
        time={moment(order.createdAt).format('HH:mm DD/MM/YYYY')}
        total={formatCurrency(order.subtotal || 0)}
        extra={
          order.accumulatedPointsToUse > 0
            ? tProfile('profile.account.orders.usedPoints', { points: order.accumulatedPointsToUse })
            : undefined
        }
        itemsSummary={
          <>
            {shown.map((s, i) => (
              <span key={i}>
                {i > 0 && ', '}
                {s}
              </span>
            ))}
            {more > 0 && <span> {tProfile('profile.account.orders.moreItems', { count: more })}</span>}
          </>
        }
        actions={
          <>
            {order.status === OrderStatus.PENDING && (
              <Button type="button" size="sm" onClick={() => navigate(`${ROUTE.CLIENT_PAYMENT}?order=${order.slug}`)}>
                {tProfile('profile.account.orders.pay')}
              </Button>
            )}
            <Button size="sm" variant="outline" asChild>
              <Link to={`${ROUTE.CLIENT_PROFILE_HISTORY}/${order.slug}`}>{t('order.viewDetail')}</Link>
            </Button>
            {order.status === OrderStatus.PENDING && minutesLeft > 0 && (
              <Button type="button" size="sm" variant="outline" onClick={() => handleUpdateOrder(order)}>
                {tProfile('profile.account.orders.editOrder')}
              </Button>
            )}
            {order.status === OrderStatus.PENDING && (
              <CancelOrderDialog
                order={order}
                trigger={
                  <Button type="button" size="sm" variant="ghost" className="text-destructive hover:bg-destructive/10 hover:text-destructive">
                    {t('order.cancelOrder')}
                  </Button>
                }
              />
            )}
            {minutesLeft > 0 && (
              <span className="inline-flex items-center gap-1 text-[13px] text-amber-700 dark:text-amber-300">
                <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                {tProfile('profile.account.orders.editLeft', { count: minutesLeft })}
              </span>
            )}
          </>
        }
      />
    )
  }

  return (
    <div className="flex flex-col gap-3">
      <FilterChips
        ariaLabel={tProfile('profile.account.orders.statusFilter')}
        value={status}
        onChange={handleStatusChange}
        options={STATUSES.map((s) => ({ value: s, label: statusLabel(s) }))}
      />
      <AccountSection>
        {isLoading ? (
          <ListSkeleton rows={3} />
        ) : orders.length === 0 ? (
          status === OrderStatus.ALL ? (
            <EmptyState
              icon={<Receipt className="h-5 w-5" />}
              title={tProfile('profile.account.orders.empty')}
              hint={tProfile('profile.account.orders.emptyHint')}
              action={
                <Button asChild size="sm">
                  <Link to={ROUTE.CLIENT_MENU}>{tProfile('profile.account.orders.viewMenu')}</Link>
                </Button>
              }
            />
          ) : (
            <EmptyState icon={<Receipt className="h-5 w-5" />} title={tProfile('profile.account.orders.emptyFiltered')} />
          )
        ) : (
          <>
            {orders.map(renderOrder)}
            {totalPages > 1 && (
              <div className="divider-inset flex items-center justify-between gap-3 px-4 py-2.5 text-sm text-muted-foreground">
                <span className="tabular-nums">
                  {tProfile('profile.account.orders.page', { page: page, total: totalPages })}
                </span>
                <span className="flex gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={page <= 1}
                    onClick={() => handlePageChange(page - 1)}
                  >
                    {tProfile('profile.account.orders.prev')}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={page >= totalPages}
                    onClick={() => handlePageChange(page + 1)}
                  >
                    {tProfile('profile.account.orders.next')}
                  </Button>
                </span>
              </div>
            )}
          </>
        )}
      </AccountSection>
    </div>
  )
}
