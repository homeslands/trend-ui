import { describe, it, expect, beforeEach } from 'vitest'

import { useOrderFlowStore } from '@/stores'
import { PaymentMethod } from '@/constants'

const store = () => useOrderFlowStore.getState()

describe('order-flow store - tiền khách đưa (TRE-479)', () => {
  beforeEach(() => {
    store().clearAllData()
  })

  it('phiên thanh toán mới chưa có tiền khách đưa', () => {
    store().initializePayment('order-a', PaymentMethod.CASH)

    expect(store().paymentData?.cashReceived).toBeNull()
  })

  it('setCashReceived ghi và xoá được giá trị', () => {
    store().initializePayment('order-a', PaymentMethod.CASH)

    store().setCashReceived(50000)
    expect(store().paymentData?.cashReceived).toBe(50000)

    store().setCashReceived(null)
    expect(store().paymentData?.cashReceived).toBeNull()
  })

  it('setCashReceived không tạo phiên khi chưa có paymentData', () => {
    store().setCashReceived(50000)

    expect(store().paymentData).toBeNull()
  })

  it('giữ tiền khách đưa khi khởi tạo lại cùng đơn, cùng phương thức (áp voucher, điểm)', () => {
    store().initializePayment('order-a', PaymentMethod.CASH)
    store().setCashReceived(50000)

    store().initializePayment('order-a', PaymentMethod.CASH)

    expect(store().paymentData?.cashReceived).toBe(50000)
  })

  it('xoá tiền khách đưa khi chuyển sang đơn khác', () => {
    store().initializePayment('order-a', PaymentMethod.CASH)
    store().setCashReceived(50000)

    store().initializePayment('order-b', PaymentMethod.CASH)

    expect(store().paymentData?.cashReceived).toBeNull()
  })

  it('xoá tiền khách đưa khi khởi tạo lại cùng đơn nhưng khác phương thức', () => {
    store().initializePayment('order-a', PaymentMethod.CASH)
    store().setCashReceived(50000)

    store().initializePayment('order-a', PaymentMethod.BANK_TRANSFER)

    expect(store().paymentData?.cashReceived).toBeNull()
  })

  it('xoá tiền khách đưa khi đổi phương thức thanh toán', () => {
    store().initializePayment('order-a', PaymentMethod.CASH)
    store().setCashReceived(50000)

    store().updatePaymentMethod(PaymentMethod.BANK_TRANSFER)

    expect(store().paymentData?.cashReceived).toBeNull()
  })

  it('giữ tiền khách đưa khi chọn lại đúng phương thức đang dùng', () => {
    store().initializePayment('order-a', PaymentMethod.CASH)
    store().setCashReceived(50000)

    store().updatePaymentMethod(PaymentMethod.CASH)

    expect(store().paymentData?.cashReceived).toBe(50000)
  })

  it('giữ số đã gõ khi phương thức trong store mới chuyển sang tiền mặt (chờ xác thực voucher)', () => {
    store().initializePayment('order-a', PaymentMethod.BANK_TRANSFER)
    store().setCashReceived(50000)

    store().updatePaymentMethod(PaymentMethod.CASH)

    expect(store().paymentData?.cashReceived).toBe(50000)
  })

  it('xoá tiền khách đưa khi đổi sang phương thức khác không phải tiền mặt', () => {
    store().initializePayment('order-a', PaymentMethod.CASH)
    store().setCashReceived(50000)

    store().updatePaymentMethod(PaymentMethod.POINT)

    expect(store().paymentData?.cashReceived).toBeNull()
  })

  it('clearPaymentData xoá luôn tiền khách đưa', () => {
    store().initializePayment('order-a', PaymentMethod.CASH)
    store().setCashReceived(50000)

    store().clearPaymentData()

    expect(store().paymentData).toBeNull()
  })
})
