import { IOrder } from '@/types'

/**
 * Chỉ nhận order đúng đơn đang hiển thị.
 *
 * `useOrderBySlug` bật `placeholderData: keepPreviousData` (`src/hooks/use-order.ts`),
 * nên khi thu ngân chuyển đơn, query vẫn trả về dữ liệu của đơn TRƯỚC cho tới lúc
 * request mới xong. Màn hình phụ đọc thẳng giá trị đó sẽ hiển thị nhầm món, tổng tiền
 * và thông tin cá nhân của khách trước (TRE-476).
 */
export function pickOrderForSlug(
  order: IOrder | undefined | null,
  slug: string,
): IOrder | null {
  if (!order || !slug) return null
  return order.slug === slug ? order : null
}

const VISIBLE_PHONE_HEAD = 4
const VISIBLE_PHONE_TAIL = 3

/**
 * Che phần giữa số điện thoại, giữ đủ hai đầu để chính chủ nhận ra số của mình.
 *
 * Màn hình phụ quay ra quầy nên người đứng xếp hàng phía sau cũng đọc được. Ở bước
 * thanh toán khách đã soát thông tin xong từ bước đặt món, nên số đầy đủ không còn
 * tác dụng gì cho họ nữa — chỉ còn là thứ để lộ (TRE-476).
 */
export function maskPhoneNumber(phone: string | null | undefined): string {
  if (!phone) return ''

  const trimmed = phone.trim()
  if (!trimmed) return ''
  // Quá ngắn để chừa hai đầu mà vẫn còn gì đó bị che thì che sạch, không hé nửa vời.
  if (trimmed.length <= VISIBLE_PHONE_HEAD + VISIBLE_PHONE_TAIL) return '***'

  return `${trimmed.slice(0, VISIBLE_PHONE_HEAD)}***${trimmed.slice(-VISIBLE_PHONE_TAIL)}`
}

/**
 * Bỏ số nhà và tên đường, chỉ giữ lại phần hành chính (phường/quận/thành phố).
 *
 * Thành phần đầu tiên mới là thứ định danh được tới từng hộ; phần còn lại đủ để khách
 * nhận ra đơn của mình mà không chỉ đường cho người lạ tới tận nhà.
 *
 * Trả về `null` khi địa chỉ không tách được thành phần — lúc đó không biết phần nào là
 * định danh nên ẩn hẳn dòng địa chỉ, an toàn hơn là đoán.
 */
export function shortenAddress(address: string | null | undefined): string | null {
  if (!address) return null

  const parts = address
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean)
  if (parts.length < 2) return null

  return `… ${parts.slice(1).join(', ')}`
}

/** Ba khoản giảm giá màn hình phụ gộp lại. Chỉ nhận đúng các trường nó cần. */
interface IDiscountBreakdown {
  promotionDiscount?: number
  voucherDiscount?: number
  accumulatedPointsToUse?: number
}

/**
 * Cộng khuyến mãi + voucher + điểm tích lũy thành một khoản duy nhất.
 *
 * Ở thang chữ 20px, ba dòng giảm giá riêng biệt chiếm ~84px trong cột phải — đúng phần
 * chiều cao mà ảnh QR cần để không tụt xuống dưới sàn 180px. Khách cần biết mình được
 * giảm bao nhiêu; chi tiết từng loại vẫn còn ở màn thu ngân và trên hóa đơn in.
 *
 * Phí giao hàng KHÔNG nằm trong đây — nó cộng thêm chứ không giảm đi.
 */
export function sumDiscounts(totals: IDiscountBreakdown | null | undefined): number {
  if (!totals) return 0

  return (
    (totals.promotionDiscount || 0) +
    (totals.voucherDiscount || 0) +
    (totals.accumulatedPointsToUse || 0)
  )
}
