import { IOrder } from '@/types'

/**
 * Chữ ký của một payload order từ API, dùng để quyết định có cần sync vào store không.
 *
 * Điều kiện sync cũ so API với STORE (`apiHasPayment !== storeHasPayment`). Store thì
 * được phép bất đồng ý với API — nó từng giữ lại payment đã bị BE huỷ — nên phép so ấy
 * không có điểm dừng: sync xong điều kiện vẫn đúng, mà mỗi lần sync lại tạo object mới
 * nên effect chạy lại, và React ném #185 giữa lúc thu ngân đang thu tiền (TRE-478).
 *
 * So API với LẦN API GẦN NHẤT ĐÃ SYNC thì luôn hội tụ, bất kể về sau store gộp dữ liệu
 * kiểu gì: một bất đồng thuận mới sẽ thoái hoá thành "không sync", không thành sập trang.
 *
 * Các trường được chọn là những thứ màn thanh toán và màn hình phụ thật sự đọc; thêm
 * trường vào đây là an toàn, bỏ bớt thì có nguy cơ bỏ lỡ một lần sync cần thiết.
 */
export function buildOrderSyncSignature(order: IOrder | null | undefined): string {
  if (!order) return ''

  return [
    order.slug,
    order.payment?.slug ?? 'none',
    order.subtotal ?? 0,
    order.orderItems?.length ?? 0,
    order.voucher?.slug ?? 'none',
    (order as { updatedAt?: string }).updatedAt ?? '',
  ].join('|')
}
