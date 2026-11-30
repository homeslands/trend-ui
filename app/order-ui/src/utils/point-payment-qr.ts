import { isAxiosError } from 'axios'

import { PaymentMethod, paymentStatus } from '@/constants'
import { IApiErrorResponse, IOrder } from '@/types'

const POINT_QR_PREFIX = '0002'
const POINT_QR_MARKER = 'ORDER.POINT'

/**
 * Kiểm tra sơ bộ chuỗi quét được có phải QR xu của hệ thống không, để QR ngân hàng hay
 * URL bị từ chối ngay trên màn quét thay vì tốn một request. BE vẫn kiểm tra CRC và đối
 * chiếu DB (160212/160213) — đây không phải chốt bảo mật.
 */
export function isPointPaymentQrData(raw: string | null | undefined): boolean {
  const value = raw?.trim() ?? ''
  return value.startsWith(POINT_QR_PREFIX) && value.includes(POINT_QR_MARKER)
}

/**
 * Đơn đang có QR xu chờ người quét. Kiểu `self` hoàn tất ngay trong một lần gọi nên không
 * bao giờ để lại payment POINT pending — pending + có ảnh QR nghĩa là kiểu `qr`.
 */
export function hasPendingPointQr(order: IOrder | null | undefined): boolean {
  const payment = order?.payment
  return (
    !!payment &&
    payment.paymentMethod === PaymentMethod.POINT &&
    payment.statusCode === paymentStatus.PENDING &&
    !!payment.qrCode?.trim()
  )
}

/** QR xu còn quét được: số xu trong QR vẫn bằng tổng đơn. Đơn bị sửa thì BE đã huỷ QR. */
export function isPointQrUsable(order: IOrder | null | undefined): boolean {
  return hasPendingPointQr(order) && order!.payment.amount === order!.subtotal
}

export function getApiErrorCode(error: unknown): number | undefined {
  if (!isAxiosError(error)) return undefined
  return (error.response?.data as IApiErrorResponse | undefined)?.statusCode
}

export function getHttpStatus(error: unknown): number | undefined {
  return isAxiosError(error) ? error.response?.status : undefined
}
