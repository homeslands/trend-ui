import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'

import { getOrderBySlug } from '@/api'
import { POINT_QR_ORDER_POLLING_INTERVAL_MS, POINT_QR_ORDER_POLLING_TIMEOUT_MS } from '@/constants'
import { IOrder, OrderStatus } from '@/types'
import { getHttpStatus } from '@/utils'

/**
 * - `paid`: đọc được đơn và đơn đã PAID (kèm `order` để biết chủ đơn là ai).
 * - `unreadable`: BE từ chối đọc đơn (403/404) — người trả hộ không phải chủ đơn.
 * - `timeout`: quá thời gian mà đơn chưa lên PAID.
 */
export type PointQrPollingOutcome = 'waiting' | 'paid' | 'unreadable' | 'timeout'

/** Người trả hộ không phải chủ đơn: BE chặn GET /orders/{slug} bằng 403/404. */
const UNREADABLE_ORDER_STATUSES = [403, 404]

/**
 * Chờ đơn lên PAID sau khi khách trả QR xu (BE chuyển trạng thái qua job, trễ vài giây).
 *
 * Lỗi khác ngoài 403/404 (mạng chập chờn, 5xx tạm thời...) KHÔNG dừng theo dõi: giữ
 * `waiting` để `refetchInterval` poll tiếp tới khi có kết quả hoặc hết 30s — dừng ngay ở
 * lỗi bất kỳ từng khiến một lần 500 thoáng qua bị báo `timeout` oan trong khi khoản xu
 * đã trừ và đơn có thể đã PAID ngay sau đó.
 */
export function usePointQrOrderPolling(
  orderSlug: string,
  enabled: boolean,
): { outcome: PointQrPollingOutcome; order?: IOrder } {
  const active = enabled && !!orderSlug
  const [isTimedOut, setIsTimedOut] = useState(false)

  useEffect(() => {
    setIsTimedOut(false)
    if (!active) return
    const timer = setTimeout(() => setIsTimedOut(true), POINT_QR_ORDER_POLLING_TIMEOUT_MS)
    return () => clearTimeout(timer)
  }, [active])

  const query = useQuery({
    queryKey: ['order', orderSlug, 'point-qr-polling'],
    queryFn: () => getOrderBySlug(orderSlug),
    enabled: active && !isTimedOut,
    refetchInterval: (q) =>
      q.state.data?.result?.status === OrderStatus.PAID ? false : POINT_QR_ORDER_POLLING_INTERVAL_MS,
    retry: false,
    meta: { ignoreGlobalError: true },
  })

  if (!active) return { outcome: 'waiting' }
  const order = query.data?.result
  if (order?.status === OrderStatus.PAID) return { outcome: 'paid', order }
  const httpStatus = query.isError ? getHttpStatus(query.error) : undefined
  if (httpStatus != null && UNREADABLE_ORDER_STATUSES.includes(httpStatus)) {
    return { outcome: 'unreadable' }
  }
  if (isTimedOut) return { outcome: 'timeout' }
  return { outcome: 'waiting' }
}
