import { describe, it, expect, beforeEach } from 'vitest'
import { renderHook } from '@testing-library/react'

import { useOrderFlowStore } from '@/stores'
import { PaymentMethod } from '@/constants'
import { useSyncPaymentMethodToStore } from '../use-sync-payment-method'

describe('useSyncPaymentMethodToStore', () => {
  beforeEach(() => {
    useOrderFlowStore.getState().clearAllData()
  })

  it('đồng bộ store theo phương thức suy ra khi không có pending method', () => {
    useOrderFlowStore.getState().initializePayment('order-a', PaymentMethod.BANK_TRANSFER)

    renderHook(() => useSyncPaymentMethodToStore('order-a', PaymentMethod.CASH, undefined))

    expect(useOrderFlowStore.getState().paymentData?.paymentMethod).toBe(PaymentMethod.CASH)
  })

  it('không đồng bộ khi đang có pending method (đợi voucher/remove voucher)', () => {
    useOrderFlowStore.getState().initializePayment('order-a', PaymentMethod.BANK_TRANSFER)

    renderHook(() =>
      useSyncPaymentMethodToStore('order-a', PaymentMethod.CASH, PaymentMethod.CASH),
    )

    expect(useOrderFlowStore.getState().paymentData?.paymentMethod).toBe(
      PaymentMethod.BANK_TRANSFER,
    )
  })

  it('không đồng bộ khi paymentData thuộc đơn khác với slug hiện tại', () => {
    useOrderFlowStore.getState().initializePayment('order-b', PaymentMethod.BANK_TRANSFER)

    renderHook(() => useSyncPaymentMethodToStore('order-a', PaymentMethod.CASH, undefined))

    expect(useOrderFlowStore.getState().paymentData?.paymentMethod).toBe(
      PaymentMethod.BANK_TRANSFER,
    )
  })

  it('không gọi updatePaymentMethod khi store đã đúng phương thức suy ra', () => {
    useOrderFlowStore.getState().initializePayment('order-a', PaymentMethod.CASH)
    const lastModifiedBefore = useOrderFlowStore.getState().lastModified

    renderHook(() => useSyncPaymentMethodToStore('order-a', PaymentMethod.CASH, undefined))

    expect(useOrderFlowStore.getState().lastModified).toBe(lastModifiedBefore)
  })

  it('giữ nguyên token khi phương thức suy ra không đổi', () => {
    useOrderFlowStore.getState().initializePayment('order-a', PaymentMethod.POINT)
    useOrderFlowStore.getState().updatePaymentMethod(PaymentMethod.POINT, 'txn-1', 'qr-1')

    renderHook(() => useSyncPaymentMethodToStore('order-a', PaymentMethod.POINT, undefined))

    expect(useOrderFlowStore.getState().paymentData?.transactionId).toBe('txn-1')
    expect(useOrderFlowStore.getState().paymentData?.qrToken).toBe('qr-1')
  })

  it('giữ nguyên qrToken khi đồng bộ sang phương thức khác', () => {
    useOrderFlowStore.getState().initializePayment('order-a', PaymentMethod.BANK_TRANSFER)
    useOrderFlowStore.getState().setPaymentData({ qrToken: 'tok' })

    renderHook(() => useSyncPaymentMethodToStore('order-a', PaymentMethod.POINT, undefined))

    expect(useOrderFlowStore.getState().paymentData?.paymentMethod).toBe(PaymentMethod.POINT)
    expect(useOrderFlowStore.getState().paymentData?.qrToken).toBe('tok')
  })
})
