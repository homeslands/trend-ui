import { describe, it, expect } from 'vitest'

import { Role } from '@/constants'
import { OrderStatus } from '@/types'
import { canCompleteOrder } from '../order-actions'

describe('canCompleteOrder', () => {
  it.each([OrderStatus.PAID, OrderStatus.SHIPPING])('cho phép đơn %s', (status) => {
    expect(canCompleteOrder({ status }, Role.STAFF)).toBe(true)
  })

  it.each([OrderStatus.PENDING, OrderStatus.COMPLETED, OrderStatus.FAILED])(
    'không cho phép đơn %s (BE trả lỗi 1010039)',
    (status) => {
      expect(canCompleteOrder({ status }, Role.STAFF)).toBe(false)
    },
  )

  it('không cho phép Chef', () => {
    expect(canCompleteOrder({ status: OrderStatus.PAID }, Role.CHEF)).toBe(false)
  })

  it('chưa có đơn hoặc chưa có role thì không cho phép', () => {
    expect(canCompleteOrder(null, Role.STAFF)).toBe(false)
    expect(canCompleteOrder({ status: OrderStatus.PAID }, undefined)).toBe(false)
  })
})
