import { PointPaymentQrStatus } from '@/constants'

/** `PointPaymentQrResponseDto` — result của GET /payment/qr/point và POST /payment/qr/point/pay. */
export interface IPointPaymentQr {
  slug: string
  code: string
  amount: number
  status: PointPaymentQrStatus
  orderSlug: string
  branchName?: string
  paidAt?: string
  createdAt: string
}

export interface IPayPointPaymentQrRequest {
  qrData: string
}
