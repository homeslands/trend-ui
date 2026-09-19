import { describe, it, expect } from 'vitest'

import { PaymentMethod, paymentStatus, PointPaymentType } from '@/constants'
import { IOrder } from '@/types'
import { resolveStaffQrDisplay } from '../staff-qr-display'

const NONE = { qrCode: '', variant: null }

function order(payment: Record<string, unknown> | null, subtotal = 44000): IOrder {
  return { slug: 'order-a', subtotal, payment } as unknown as IOrder
}

const bankPayment = {
  paymentMethod: PaymentMethod.BANK_TRANSFER,
  statusCode: paymentStatus.PENDING,
  qrCode: 'bank-qr',
  amount: 44000,
}
const pointPayment = { ...bankPayment, paymentMethod: PaymentMethod.POINT, qrCode: 'point-qr' }

describe('resolveStaffQrDisplay', () => {
  it('chuyển khoản đang chọn + payment chuyển khoản → QR ngân hàng', () => {
    expect(
      resolveStaffQrDisplay({ order: order(bankPayment), paymentMethod: PaymentMethod.BANK_TRANSFER, pointPaymentType: undefined, storeQrCode: '' }),
    ).toEqual({ qrCode: 'bank-qr', variant: 'bank-transfer' })
  })

  it('POINT + qr + payment POINT đang chờ → QR xu', () => {
    expect(
      resolveStaffQrDisplay({ order: order(pointPayment), paymentMethod: PaymentMethod.POINT, pointPaymentType: PointPaymentType.QR, storeQrCode: '' }),
    ).toEqual({ qrCode: 'point-qr', variant: 'point' })
  })

  it('không bao giờ hiện QR xu dưới nhãn chuyển khoản (và ngược lại)', () => {
    expect(
      resolveStaffQrDisplay({ order: order(pointPayment), paymentMethod: PaymentMethod.BANK_TRANSFER, pointPaymentType: undefined, storeQrCode: 'point-qr' }),
    ).toEqual(NONE)
    expect(
      resolveStaffQrDisplay({ order: order(bankPayment), paymentMethod: PaymentMethod.POINT, pointPaymentType: PointPaymentType.QR, storeQrCode: 'bank-qr' }),
    ).toEqual(NONE)
  })

  it('POINT kiểu self hoặc chưa chọn kiểu → không hiện QR', () => {
    for (const type of [PointPaymentType.SELF, undefined]) {
      expect(
        resolveStaffQrDisplay({ order: order(pointPayment), paymentMethod: PaymentMethod.POINT, pointPaymentType: type, storeQrCode: '' }),
      ).toEqual(NONE)
    }
  })

  it('số tiền lệch tổng đơn (đơn đã sửa) → ẩn QR', () => {
    expect(
      resolveStaffQrDisplay({ order: order(pointPayment, 50000), paymentMethod: PaymentMethod.POINT, pointPaymentType: PointPaymentType.QR, storeQrCode: '' }),
    ).toEqual(NONE)
  })

  it('API chưa trả ảnh thì dùng ảnh trong store', () => {
    expect(
      resolveStaffQrDisplay({ order: order({ ...bankPayment, qrCode: '' }), paymentMethod: PaymentMethod.BANK_TRANSFER, pointPaymentType: undefined, storeQrCode: 'store-qr' }),
    ).toEqual({ qrCode: 'store-qr', variant: 'bank-transfer' })
  })

  it('không có đơn hoặc payment → không hiện', () => {
    expect(resolveStaffQrDisplay({ order: undefined, paymentMethod: PaymentMethod.BANK_TRANSFER, pointPaymentType: undefined, storeQrCode: 'x' })).toEqual(NONE)
    expect(resolveStaffQrDisplay({ order: order(null), paymentMethod: PaymentMethod.BANK_TRANSFER, pointPaymentType: undefined, storeQrCode: 'x' })).toEqual(NONE)
  })
})
