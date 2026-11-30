import { describe, it, expect } from 'vitest'
import { AxiosError, AxiosHeaders } from 'axios'

import { PaymentMethod, paymentStatus } from '@/constants'
import { IOrder } from '@/types'
import {
  getApiErrorCode,
  getHttpStatus,
  hasPendingPointQr,
  isPointPaymentQrData,
  isPointQrUsable,
} from '../point-payment-qr'

const VALID_QR =
  '00020101021238830011ORDER.POINT0164' +
  'a'.repeat(64) +
  '540544000' +
  '5802VN' +
  '62280110order-abcd0710branch-001' +
  '63049246'

const VIETQR =
  '00020101021238570010A000000727012700069704220113123456789012340208QRIBFTTA53037045405440005802VN6304ABCD'

function orderWith(payment: Partial<IOrder['payment']> | null, subtotal = 44000): IOrder {
  return { slug: 'order-a', subtotal, payment } as unknown as IOrder
}

describe('isPointPaymentQrData', () => {
  it('nhận chuỗi EMVCo của QR xu', () => {
    expect(isPointPaymentQrData(VALID_QR)).toBe(true)
  })

  it('bỏ khoảng trắng hai đầu trước khi kiểm tra', () => {
    expect(isPointPaymentQrData(`  ${VALID_QR}\n`)).toBe(true)
  })

  it('từ chối QR chuyển khoản VietQR', () => {
    expect(isPointPaymentQrData(VIETQR)).toBe(false)
  })

  it('từ chối URL, chuỗi rỗng, null', () => {
    expect(isPointPaymentQrData('https://order.cmsiot.net/menu')).toBe(false)
    expect(isPointPaymentQrData('')).toBe(false)
    expect(isPointPaymentQrData(null)).toBe(false)
    expect(isPointPaymentQrData(undefined)).toBe(false)
  })

  it('từ chối chuỗi có ORDER.POINT nhưng không mở đầu bằng 0002', () => {
    expect(isPointPaymentQrData('hello ORDER.POINT')).toBe(false)
  })
})

describe('hasPendingPointQr / isPointQrUsable', () => {
  const pendingPoint = {
    paymentMethod: PaymentMethod.POINT,
    statusCode: paymentStatus.PENDING,
    qrCode: 'data:image/png;base64,xxx',
    amount: 44000,
  }

  it('POINT + pending + có ảnh → có QR xu đang chờ, còn dùng được khi số tiền khớp', () => {
    const order = orderWith(pendingPoint)
    expect(hasPendingPointQr(order)).toBe(true)
    expect(isPointQrUsable(order)).toBe(true)
  })

  it('số tiền QR lệch tổng đơn (đơn đã bị sửa) → vẫn pending nhưng không dùng được', () => {
    const order = orderWith(pendingPoint, 50000)
    expect(hasPendingPointQr(order)).toBe(true)
    expect(isPointQrUsable(order)).toBe(false)
  })

  it('POINT đã completed (kiểu self hoặc đã có người trả) → không phải QR đang chờ', () => {
    expect(hasPendingPointQr(orderWith({ ...pendingPoint, statusCode: paymentStatus.COMPLETED }))).toBe(false)
  })

  it('không có ảnh QR, khác phương thức, hoặc không có payment → false', () => {
    expect(hasPendingPointQr(orderWith({ ...pendingPoint, qrCode: '  ' }))).toBe(false)
    expect(hasPendingPointQr(orderWith({ ...pendingPoint, paymentMethod: PaymentMethod.BANK_TRANSFER }))).toBe(false)
    expect(hasPendingPointQr(orderWith(null))).toBe(false)
    expect(hasPendingPointQr(undefined)).toBe(false)
  })
})

describe('getApiErrorCode / getHttpStatus', () => {
  function axiosErrorWith(status: number, data: unknown) {
    return new AxiosError('fail', 'ERR_BAD_REQUEST', undefined, undefined, {
      status,
      statusText: '',
      headers: {},
      config: { headers: new AxiosHeaders() },
      data,
    })
  }

  it('đọc statusCode nghiệp vụ và HTTP status từ lỗi axios', () => {
    const error = axiosErrorWith(400, { statusCode: 160207, message: 'paid' })
    expect(getApiErrorCode(error)).toBe(160207)
    expect(getHttpStatus(error)).toBe(400)
  })

  it('lỗi không phải axios → undefined', () => {
    expect(getApiErrorCode(new Error('x'))).toBeUndefined()
    expect(getHttpStatus('x')).toBeUndefined()
  })
})
