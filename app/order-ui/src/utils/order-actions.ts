import { Role } from '@/constants'
import { IOrder, OrderStatus } from '@/types'

/**
 * Khớp điều kiện của BE cho PATCH /orders/:slug/complete:
 * - chỉ đơn PAID hoặc SHIPPING (sai trạng thái: lỗi 1010039)
 * - mọi role nhân viên trừ Chef
 */
export const canCompleteOrder = (
  order: Pick<IOrder, 'status'> | null | undefined,
  roleName: string | null | undefined,
): boolean => {
  if (!order || !roleName || roleName === Role.CHEF) return false
  return order.status === OrderStatus.PAID || order.status === OrderStatus.SHIPPING
}
