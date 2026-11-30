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
 * Cộng khuyến mãi + voucher + điểm tích lũy thành một khoản duy nhất: tổng được giảm, và
 * là số tiền của dòng gộp khi `pickDiscountRows` phải gộp (có thẻ QR, từ hai loại trở lên).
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

/**
 * Vùng cuộn còn nội dung bị khuất dưới đáy không. Chừa 1px cho sai số làm tròn subpixel,
 * nếu không lớp mờ gợi ý "còn món bên dưới" cứ bật lại khi đã cuộn sát đáy.
 */
export function hasMoreBelow(scrollTop: number, clientHeight: number, scrollHeight: number): boolean {
  return scrollTop + clientHeight < scrollHeight - 1
}

export type DiscountKind = 'promotion' | 'voucher' | 'loyaltyPoint'

export interface IDiscountLine {
  kind: DiscountKind
  amount: number
}

/** Một dòng giảm giá thật sự render: một loại cụ thể, hoặc `total` khi phải gộp. */
export interface IDiscountRow {
  kind: DiscountKind | 'total'
  amount: number
}

/** Các khoản giảm giá khác 0, theo đúng thứ tự màn thu ngân liệt kê. */
export function buildDiscountLines(totals: IDiscountBreakdown | null | undefined): IDiscountLine[] {
  if (!totals) return []

  const lines: IDiscountLine[] = [
    { kind: 'promotion', amount: totals.promotionDiscount || 0 },
    { kind: 'voucher', amount: totals.voucherDiscount || 0 },
    { kind: 'loyaltyPoint', amount: totals.accumulatedPointsToUse || 0 },
  ]
  return lines.filter((line) => line.amount > 0)
}

/**
 * Chọn dòng giảm giá để render, cùng nhãn với màn thu ngân (TRE-479).
 *
 * Không có thẻ QR thì tách theo loại. Có thẻ QR mà từ hai loại trở lên thì gộp một dòng:
 * ở thang chữ 20px mỗi dòng tốn ~36px trong cột phải, ba dòng riêng ăn đúng phần chiều cao
 * mà ảnh QR cần để không tụt xuống dưới sàn 180px (xem `renderPaymentSummary` ở page.tsx).
 * Chỉ một loại thì một dòng dù tách hay gộp, nên vẫn giữ nhãn cụ thể.
 */
export function pickDiscountRows(lines: IDiscountLine[], hasQrCard: boolean): IDiscountRow[] {
  if (hasQrCard && lines.length > 1) {
    return [{ kind: 'total', amount: lines.reduce((sum, line) => sum + line.amount, 0) }]
  }
  return lines
}
