import moment from 'moment'

import { OrderStatus } from '@/types'

/** Tông màu pill theo trạng thái đơn món */
export const ORDER_STATUS_TONE: Record<string, 'ok' | 'warn' | 'info' | 'danger' | 'mute'> = {
  [OrderStatus.PENDING]: 'warn',
  [OrderStatus.PAID]: 'info',
  [OrderStatus.SHIPPING]: 'info',
  [OrderStatus.COMPLETED]: 'ok',
  [OrderStatus.FAILED]: 'danger',
}

/** "Tên (size) × SL" cho tối đa `max` món, còn lại đếm `more` */
export const summarizeOrderItems = (
  items: { name: string; size?: string | null; quantity: number }[],
  max = 3,
): { shown: string[]; more: number } => ({
  shown: items.slice(0, max).map((i) => `${i.name}${i.size ? ` (${i.size})` : ''} × ${i.quantity}`),
  more: Math.max(0, items.length - max),
})

/** Số phút còn được sửa đơn chờ thanh toán (cửa sổ 15 phút từ lúc tạo), làm tròn lên; hết → 0 */
export const getEditMinutesLeft = (createdAt: string, now: moment.Moment = moment(), window = 15): number => {
  const left = moment(createdAt).add(window, 'minutes').diff(now, 'seconds')
  return left > 0 ? Math.ceil(left / 60) : 0
}
