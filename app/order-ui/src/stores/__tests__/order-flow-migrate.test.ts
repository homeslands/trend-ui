import { describe, it, expect } from 'vitest'

import { PaymentMethod } from '@/constants'
import {
  migrateOrderFlowPersistedState,
  OrderFlowStep,
} from '../order-flow.store'

/**
 * Bản ghi v1 nằm sẵn trên máy thu ngân do `initializePayment` cũ kế thừa QR/orderData
 * qua các lần đổi đơn: `orderSlug` là đơn X nhưng `orderData`/`qrCode` là của đơn Y.
 */
const persistedV1 = {
  currentStep: OrderFlowStep.PAYMENT,
  orderingData: null,
  paymentData: {
    orderSlug: 'order-x',
    paymentMethod: PaymentMethod.BANK_TRANSFER,
    qrCode: 'qr-cua-don-y',
    paymentSlug: 'payment-cua-don-y',
    isQrValid: true,
    orderData: { slug: 'order-y' },
  },
  updatingData: null,
  lastModified: 1234,
}

describe('migrateOrderFlowPersistedState', () => {
  it('bỏ phiên thanh toán của bản ghi v1 vì QR trong đó có thể thuộc đơn khác', () => {
    const migrated = migrateOrderFlowPersistedState(persistedV1, 1)

    expect(migrated.paymentData).toBeNull()
    expect(migrated.currentStep).toBe(OrderFlowStep.ORDERING)
  })

  it('giữ nguyên phần state không liên quan tới thanh toán của bản ghi v1', () => {
    const withOrdering = {
      ...persistedV1,
      orderingData: { slug: 'cart-1', orderItems: [] },
    }

    const migrated = migrateOrderFlowPersistedState(withOrdering, 1)

    expect(migrated.orderingData).toEqual({ slug: 'cart-1', orderItems: [] })
    expect(migrated.updatingData).toBeNull()
    expect(migrated.lastModified).toBe(1234)
  })

  it('không đụng vào bản ghi đã ở version 2 trở lên', () => {
    const persistedV2 = { ...persistedV1 }

    expect(migrateOrderFlowPersistedState(persistedV2, 2)).toBe(persistedV2)
    expect(migrateOrderFlowPersistedState(persistedV2, 3)).toBe(persistedV2)
  })

  it('không nổ khi storage rỗng hoặc hỏng', () => {
    expect(migrateOrderFlowPersistedState(undefined, 1).paymentData).toBeNull()
    expect(migrateOrderFlowPersistedState(null, 1).currentStep).toBe(
      OrderFlowStep.ORDERING,
    )
  })
})
