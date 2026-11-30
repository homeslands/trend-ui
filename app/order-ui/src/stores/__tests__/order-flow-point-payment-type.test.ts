import { describe, it, expect, beforeEach } from 'vitest'

import { useOrderFlowStore } from '@/stores'
import { PaymentMethod, PointPaymentType } from '@/constants'

const store = () => useOrderFlowStore.getState()

describe('order-flow store - kiểu trả xu (TRE-481)', () => {
  beforeEach(() => {
    store().clearAllData()
    store().initializePayment('order-a', PaymentMethod.BANK_TRANSFER)
  })

  it('lưu kiểu QR khi chọn POINT + qr', () => {
    store().updatePaymentMethod(PaymentMethod.POINT, undefined, undefined, PointPaymentType.QR)

    expect(store().paymentData?.paymentMethod).toBe(PaymentMethod.POINT)
    expect(store().paymentData?.pointPaymentType).toBe(PointPaymentType.QR)
  })

  it('giữ kiểu cũ khi cập nhật POINT mà không truyền kiểu (vd đồng bộ phương thức)', () => {
    store().updatePaymentMethod(PaymentMethod.POINT, undefined, undefined, PointPaymentType.QR)
    store().updatePaymentMethod(PaymentMethod.POINT)

    expect(store().paymentData?.pointPaymentType).toBe(PointPaymentType.QR)
  })

  it('đổi sang phương thức khác POINT thì xoá kiểu', () => {
    store().updatePaymentMethod(PaymentMethod.POINT, undefined, undefined, PointPaymentType.QR)
    store().updatePaymentMethod(PaymentMethod.CASH)

    expect(store().paymentData?.pointPaymentType).toBeUndefined()
  })

  it('không xoá qrCode khi đổi phương thức — trang tự quyết định QR nào được hiện', () => {
    store().updateQrCode('qr-image')
    store().updatePaymentMethod(PaymentMethod.POINT, undefined, undefined, PointPaymentType.QR)

    expect(store().paymentData?.qrCode).toBe('qr-image')
  })

  it('khởi tạo lại cùng đơn, cùng POINT thì giữ kiểu; khác đơn thì bỏ', () => {
    store().updatePaymentMethod(PaymentMethod.POINT, undefined, undefined, PointPaymentType.QR)

    store().initializePayment('order-a', PaymentMethod.POINT)
    expect(store().paymentData?.pointPaymentType).toBe(PointPaymentType.QR)

    store().initializePayment('order-b', PaymentMethod.POINT)
    expect(store().paymentData?.pointPaymentType).toBeUndefined()
  })
})
