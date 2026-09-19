import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'

import { getOrderBySlug } from '@/api'
import { POINT_QR_ORDER_POLLING_INTERVAL_MS, POINT_QR_ORDER_POLLING_TIMEOUT_MS } from '@/constants'
import { OrderStatus } from '@/types'
import { getHttpStatus } from '@/utils'

export type PointQrPollingOutcome = 'waiting' | 'paid' | 'unconfirmed'

/** Người trả hộ không phải chủ đơn: BE chặn GET /orders/{slug} bằng 403/404. */
const UNREADABLE_ORDER_STATUSES = [403, 404]

/**
 * Chờ đơn lên PAID sau khi khách trả QR xu (BE chuyển trạng thái qua job, trễ vài giây).
 *
 * `unconfirmed` khi quá thời gian HOẶC BE từ chối đọc đơn (403/404 — người trả hộ không
 * phải chủ đơn). Lỗi khác (mạng chập chờn, 5xx tạm thời...) KHÔNG dừng theo dõi: giữ
 * `waiting` để `refetchInterval` poll tiếp tới khi có kết quả hoặc hết 30s — dừng ngay ở
 * lỗi bất kỳ từng khiến một lần 500 thoáng qua bị báo `unconfirmed` oan trong khi khoản xu
 * đã trừ và đơn có thể đã PAID ngay sau đó.
 */
export function usePointQrOrderPolling(
  orderSlug: string,
  enabled: boolean,
): { outcome: PointQrPollingOutcome } {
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
  if (query.data?.result?.status === OrderStatus.PAID) return { outcome: 'paid' }
  const httpStatus = query.isError ? getHttpStatus(query.error) : undefined
  if (isTimedOut || (httpStatus != null && UNREADABLE_ORDER_STATUSES.includes(httpStatus))) {
    return { outcome: 'unconfirmed' }
  }
  return { outcome: 'waiting' }
}
