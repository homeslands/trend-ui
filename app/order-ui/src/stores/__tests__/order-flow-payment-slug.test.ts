import { describe, it, expect, beforeEach } from 'vitest'

import { useOrderFlowStore } from '@/stores'
import { PaymentMethod } from '@/constants'
import { IOrder } from '@/types'

/** Order tối giản đủ cho các assert dưới đây. */
function makeOrder(slug: string, subtotal = 50000): IOrder {
  return { slug, subtotal } as IOrder
}

/** Nạp sẵn một phiên thanh toán đã có QR + dữ liệu đơn, như sau khi thu ngân bấm thanh toán. */
function seedPaymentSession(orderSlug: string) {
  useOrderFlowStore.getState().initializePayment(orderSlug, PaymentMethod.BANK_TRANSFER)
  useOrderFlowStore.setState({
    paymentData: {
      ...useOrderFlowStore.getState().paymentData!,
      qrCode: `qr-${orderSlug}`,
      paymentSlug: `payment-${orderSlug}`,
      paymentAmount: 50000,
      transactionId: `tx-${orderSlug}`,
      qrToken: `token-${orderSlug}`,
      isQrValid: true,
      orderData: makeOrder(orderSlug),
    },
  })
}

describe('initializePayment', () => {
  beforeEach(() => {
    useOrderFlowStore.getState().clearAllData()
  })

  it('giữ QR và token khi khởi tạo lại CÙNG một đơn', () => {
    seedPaymentSession('order-a')

    useOrderFlowStore.getState().initializePayment('order-a', PaymentMethod.BANK_TRANSFER)

    const paymentData = useOrderFlowStore.getState().paymentData
    expect(paymentData?.qrCode).toBe('qr-order-a')
    expect(paymentData?.paymentSlug).toBe('payment-order-a')
    expect(paymentData?.transactionId).toBe('tx-order-a')
    expect(paymentData?.qrToken).toBe('token-order-a')
    expect(paymentData?.orderData?.slug).toBe('order-a')
  })

  it('xoá sạch dữ liệu đơn cũ khi chuyển sang đơn KHÁC', () => {
    seedPaymentSession('order-a')

    useOrderFlowStore.getState().initializePayment('order-b', PaymentMethod.BANK_TRANSFER)

    const paymentData = useOrderFlowStore.getState().paymentData
    expect(paymentData?.orderSlug).toBe('order-b')
    expect(paymentData?.qrCode).toBe('')
    expect(paymentData?.paymentSlug).toBe('')
    expect(paymentData?.isQrValid).toBe(false)
    expect(paymentData?.paymentAmount).toBeUndefined()
    expect(paymentData?.transactionId).toBeUndefined()
    expect(paymentData?.qrToken).toBeUndefined()
    expect(paymentData?.orderData).toBeUndefined()
  })
})

describe('setOrderFromAPI', () => {
  beforeEach(() => {
    useOrderFlowStore.getState().clearAllData()
  })

  it('bỏ qua order của đơn khác (keepPreviousData trả về đơn cũ)', () => {
    seedPaymentSession('order-b')

    useOrderFlowStore.getState().setOrderFromAPI(makeOrder('order-a', 999000))

    const paymentData = useOrderFlowStore.getState().paymentData
    expect(paymentData?.orderData?.slug).toBe('order-b')
    expect(paymentData?.orderData?.subtotal).toBe(50000)
  })

  it('không tự dựng payment từ QR còn sót trong store', () => {
    useOrderFlowStore.getState().initializePayment('order-b', PaymentMethod.BANK_TRANSFER)
    useOrderFlowStore.setState({
      paymentData: {
        ...useOrderFlowStore.getState().paymentData!,
        qrCode: 'qr-cu-cua-don-a',
      },
    })

    // API trả về đơn B chưa có payment.
    useOrderFlowStore.getState().setOrderFromAPI(makeOrder('order-b', 80000))

    const paymentData = useOrderFlowStore.getState().paymentData
    expect(paymentData?.orderData?.payment).toBeUndefined()
  })

  it('vẫn ghép QR của store vào payment thật khi API chưa trả qrCode', () => {
    useOrderFlowStore.getState().initializePayment('order-b', PaymentMethod.BANK_TRANSFER)
    useOrderFlowStore.setState({
      paymentData: {
        ...useOrderFlowStore.getState().paymentData!,
        qrCode: 'qr-order-b',
      },
    })

    const orderWithPayment = {
      slug: 'order-b',
      subtotal: 80000,
      payment: { slug: 'payment-order-b', amount: 80000, qrCode: '' },
    } as unknown as IOrder

    useOrderFlowStore.getState().setOrderFromAPI(orderWithPayment)

    expect(useOrderFlowStore.getState().paymentData?.orderData?.payment?.qrCode).toBe('qr-order-b')
  })
})
