import { ORDER_ALREADY_HAS_PAYMENT_ERROR, POINT_QR_ERROR } from '@/constants'

export interface InitiateErrorAction {
  /** Tải lại đơn để đồng bộ QR/trạng thái mới nhất từ server. */
  refetch: boolean
  /** Bật poll chờ đơn lên PAID (khách đã quét trả trước khi thu ngân đổi phương thức). */
  poll: boolean
}

const NONE: InitiateErrorAction = { refetch: false, poll: false }

/**
 * Quyết định thuần cho lỗi khởi tạo thanh toán (POST /payment/initiate), tách khỏi
 * `handleInitiateError` để test được không cần dựng cả `payment-page.tsx` (TRE-481).
 *
 *   - 123008 (ORDER_ALREADY_HAS_PAYMENT_ERROR): đơn đã có QR (xu hoặc chuyển khoản) từ
 *     trước — tải lại để hiện đúng QR đó thay vì để màn hình đứng yên với lỗi.
 *   - 160207 (POINT_QR_ERROR.ALREADY_PAID): khách đã quét trả QR xu ngay trước khi thu
 *     ngân đổi phương thức — giữ khoản xu đã trừ, tải lại đơn VÀ chờ đơn lên PAID (TC12).
 *   - 160209 (POINT_QR_ERROR.ORDER_NOT_PAYABLE): đơn không còn thanh toán được nữa (đã bị
 *     huỷ/thanh toán bằng đường khác) — tải lại để màn hình phản ánh đúng trạng thái (§5).
 *   - Mã khác (mạng, 5xx...): không có hành động đặc biệt, để thu ngân thử lại.
 */
export function getInitiateErrorAction(code: number | undefined): InitiateErrorAction {
  if (code === ORDER_ALREADY_HAS_PAYMENT_ERROR) return { refetch: true, poll: false }
  if (code === POINT_QR_ERROR.ALREADY_PAID) return { refetch: true, poll: true }
  if (code === POINT_QR_ERROR.ORDER_NOT_PAYABLE) return { refetch: true, poll: false }
  return NONE
}
