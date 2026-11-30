import { describe, it, expect } from 'vitest'

import { ORDER_ALREADY_HAS_PAYMENT_ERROR, POINT_QR_ERROR } from '@/constants'
import { getInitiateErrorAction } from '../initiate-error-action'

describe('getInitiateErrorAction', () => {
  it('123008 (đơn đã có QR) → tải lại đơn, không poll', () => {
    expect(getInitiateErrorAction(ORDER_ALREADY_HAS_PAYMENT_ERROR)).toEqual({
      refetch: true,
      poll: false,
    })
  })

  it('160207 (khách đã trả QR xu trước khi đổi phương thức) → tải lại đơn VÀ poll (TC12)', () => {
    expect(getInitiateErrorAction(POINT_QR_ERROR.ALREADY_PAID)).toEqual({
      refetch: true,
      poll: true,
    })
  })

  it('160209 (đơn không còn thanh toán được) → tải lại đơn, không poll (§5)', () => {
    expect(getInitiateErrorAction(POINT_QR_ERROR.ORDER_NOT_PAYABLE)).toEqual({
      refetch: true,
      poll: false,
    })
  })

  it('mã lỗi khác (mạng, 5xx...) → không hành động gì', () => {
    expect(getInitiateErrorAction(500)).toEqual({ refetch: false, poll: false })
  })

  it('không có mã lỗi → không hành động gì', () => {
    expect(getInitiateErrorAction(undefined)).toEqual({ refetch: false, poll: false })
  })
})
