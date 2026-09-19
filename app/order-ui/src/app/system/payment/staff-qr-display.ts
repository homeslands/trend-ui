import { PaymentMethod, PointPaymentType } from '@/constants'
import { IOrder } from '@/types'
import { hasPendingPointQr } from '@/utils'

export type StaffQrVariant = 'bank-transfer' | 'point'

export interface StaffQrDisplay {
  qrCode: string
  variant: StaffQrVariant | null
}

interface ResolveStaffQrDisplayInput {
  order: IOrder | null | undefined
  paymentMethod: PaymentMethod | undefined
  pointPaymentType: PointPaymentType | undefined
  storeQrCode: string | undefined
}

const NONE: StaffQrDisplay = { qrCode: '', variant: null }

/**
 * QR nào được bày cho thu ngân. Ảnh QR nằm chung một chỗ (`payment.qrCode` / store) cho
 * cả chuyển khoản lẫn xu, nên phải khớp CẢ phương thức đang chọn LẪN phương thức của
 * payment trên server — nếu không, thu ngân vừa đổi từ "QR xu" sang "Chuyển khoản" sẽ
 * thấy ảnh QR xu dưới nhãn chuyển khoản và đưa khách quét nhầm (TRE-481).
 */
export function resolveStaffQrDisplay({
  order,
  paymentMethod,
  pointPaymentType,
  storeQrCode,
}: ResolveStaffQrDisplayInput): StaffQrDisplay {
  const payment = order?.payment
  if (!order || !payment) return NONE

  const qrCode = payment.qrCode?.trim() || storeQrCode?.trim() || ''
  // Đơn bị sửa sau khi dựng mã: mã cũ mang số tiền cũ, BE đã huỷ nó.
  if (!qrCode || payment.amount !== order.subtotal) return NONE

  if (
    paymentMethod === PaymentMethod.BANK_TRANSFER &&
    payment.paymentMethod === PaymentMethod.BANK_TRANSFER
  ) {
    return { qrCode, variant: 'bank-transfer' }
  }

  if (
    paymentMethod === PaymentMethod.POINT &&
    pointPaymentType === PointPaymentType.QR &&
    hasPendingPointQr(order)
  ) {
    return { qrCode, variant: 'point' }
  }

  return NONE
}
