import { describe, it, expect, beforeEach } from 'vitest'

import { useOrderFlowStore } from '@/stores'
import { PaymentMethod } from '@/constants'
import { IOrder, IPayment } from '@/types'
import { buildOrderSyncSignature } from '../order-sync-signature'

const payment = { slug: 'pay-1', qrCode: 'QR-DATA', amount: 50000 } as IPayment
const orderWithPayment = { slug: 'order-a', subtotal: 50000, payment } as IOrder
const orderAfterEdit = { slug: 'order-a', subtotal: 70000 } as IOrder

describe('buildOrderSyncSignature', () => {
  it('trả chuỗi rỗng khi chưa có order', () => {
    expect(buildOrderSyncSignature(null)).toBe('')
  })

  it('đổi khi payment bị huỷ, để một lần sync nữa được chạy', () => {
    expect(buildOrderSyncSignature(orderWithPayment)).not.toBe(
      buildOrderSyncSignature(orderAfterEdit),
    )
  })

  it('không đổi khi cùng một payload', () => {
    expect(buildOrderSyncSignature(orderWithPayment)).toBe(
      buildOrderSyncSignature({ ...orderWithPayment }),
    )
  })
})

/**
 * Hồi quy TRE-478. Bản cũ so `apiHasPayment !== storeHasPayment`, mà store được phép
 * bất đồng ý với API, nên vòng này chạy mãi và React ném #185. Chữ ký chỉ đọc payload
 * API nên luôn hội tụ.
 */
describe('vòng sync trên màn thanh toán', () => {
  beforeEach(() => {
    useOrderFlowStore.getState().clearAllData()
  })

  it('dừng sau đúng 1 lần khi BE huỷ payment của đơn đang hiện QR', () => {
    const s = () => useOrderFlowStore.getState()
    s().initializePayment('order-a', PaymentMethod.BANK_TRANSFER)
    s().setOrderFromAPI(orderWithPayment)
    s().updateQrCode('QR-DATA')

    let synced = buildOrderSyncSignature(orderWithPayment)
    let syncs = 0
    for (let i = 0; i < 50; i++) {
      const signature = buildOrderSyncSignature(orderAfterEdit)
      if (signature === synced) break
      synced = signature
      s().setOrderFromAPI(orderAfterEdit)
      syncs++
    }

    expect(syncs).toBe(1)

    // Điều thật sự giữ cho vòng lặp không tái phát: sau khi sync, store thôi bất đồng ý
    // với API. Bản cũ giữ lại payment mà API đã bỏ, và chính sự bất đồng ý đó làm điều
    // kiện sync không bao giờ tắt.
    expect(!!s().paymentData?.orderData?.payment).toBe(!!orderAfterEdit.payment)
    expect(s().paymentData?.qrCode).toBe('')
  })

  it('phép so cũ (API với store) nay cũng hội tụ, nhờ store thôi giữ payment đã huỷ', () => {
    const s = () => useOrderFlowStore.getState()
    s().initializePayment('order-a', PaymentMethod.BANK_TRANSFER)
    s().setOrderFromAPI(orderWithPayment)
    s().updateQrCode('QR-DATA')

    let syncs = 0
    for (let i = 0; i < 50; i++) {
      const paymentData = s().paymentData
      if (!paymentData) break

      // Nguyên văn điều kiện của bản cũ, giữ lại làm lưới hồi quy.
      const apiHasPayment = !!orderAfterEdit.payment
      const storeHasPayment = !!paymentData.orderData?.payment
      const shouldSync =
        !paymentData.orderData ||
        paymentData.orderData.slug !== orderAfterEdit.slug ||
        apiHasPayment !== storeHasPayment
      if (!shouldSync) break

      s().setOrderFromAPI(orderAfterEdit)
      syncs++
    }

    expect(syncs).toBe(1)
  })
})
