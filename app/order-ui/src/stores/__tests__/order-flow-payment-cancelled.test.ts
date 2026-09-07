import { describe, it, expect, beforeEach } from 'vitest'

import { useOrderFlowStore } from '@/stores'
import { PaymentMethod } from '@/constants'
import { IOrder, IPayment } from '@/types'

const payment = { slug: 'pay-1', qrCode: 'QR-DATA', amount: 50000 } as IPayment
const orderWithPayment = { slug: 'order-a', subtotal: 50000, payment } as IOrder
/** Sau khi thu ngân sửa món, BE gọi cancelPayment -> soft delete -> GET order hết payment. */
const orderAfterEdit = { slug: 'order-a', subtotal: 70000 } as IOrder

describe('setOrderFromAPI khi BE đã huỷ payment', () => {
  beforeEach(() => {
    useOrderFlowStore.getState().clearAllData()
  })

  it('bỏ payment và dọn luôn QR khi API không còn trả payment', () => {
    const s = () => useOrderFlowStore.getState()
    s().initializePayment('order-a', PaymentMethod.BANK_TRANSFER)
    s().setOrderFromAPI(orderWithPayment)
    s().updateQrCode('QR-DATA')

    s().setOrderFromAPI(orderAfterEdit)

    expect(s().paymentData?.orderData?.payment).toBeUndefined()
    expect(s().paymentData?.qrCode).toBe('')
    expect(s().paymentData?.isQrValid).toBe(false)
    expect(s().paymentData?.paymentSlug).toBe('')
    expect(s().paymentData?.paymentAmount).toBe(0)
  })

  it('vẫn ghép QR của store vào khi API có payment nhưng chưa kèm QR', () => {
    const s = () => useOrderFlowStore.getState()
    s().initializePayment('order-a', PaymentMethod.BANK_TRANSFER)
    s().setOrderFromAPI(orderWithPayment)
    s().updateQrCode('QR-DATA')

    s().setOrderFromAPI({
      slug: 'order-a',
      subtotal: 50000,
      payment: { slug: 'pay-1', amount: 50000 } as IPayment,
    } as IOrder)

    expect(s().paymentData?.orderData?.payment?.qrCode).toBe('QR-DATA')
    expect(s().paymentData?.qrCode).toBe('QR-DATA')
  })
})
