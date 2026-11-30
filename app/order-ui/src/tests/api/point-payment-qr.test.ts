import { httpMock } from '../__mocks__/httpMock'
import { describe, it, expect, beforeEach, vi, Mock } from 'vitest'

import { http } from '@/utils'
import { getPointPaymentQr, payPointPaymentQr } from '@/api/point-payment-qr'

vi.mock('@/utils', () => ({
  http: httpMock,
}))

describe('Point payment QR API', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('getPointPaymentQr gửi qrData qua query params (axios tự encode)', async () => {
    ;(http.get as Mock).mockResolvedValue({ data: { result: { slug: 'qr-1' } } })

    const result = await getPointPaymentQr('0002 ORDER.POINT&x=1')

    expect(http.get).toHaveBeenCalledWith('/payment/qr/point', {
      params: { qrData: '0002 ORDER.POINT&x=1' },
    })
    expect(result).toEqual({ result: { slug: 'qr-1' } })
  })

  it('payPointPaymentQr POST body { qrData }', async () => {
    ;(http.post as Mock).mockResolvedValue({ data: { result: { orderSlug: 'order-a' } } })

    const result = await payPointPaymentQr({ qrData: 'abc' })

    expect(http.post).toHaveBeenCalledWith('/payment/qr/point/pay', { qrData: 'abc' })
    expect(result).toEqual({ result: { orderSlug: 'order-a' } })
  })
})
