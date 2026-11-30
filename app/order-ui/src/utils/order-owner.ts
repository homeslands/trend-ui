import { IOrderOwner } from '@/types'

/**
 * Đơn của khách vãng lai được gắn vào một tài khoản mặc định tên "Default"
 * (cùng quy ước với trang thanh toán: `owner.firstName !== 'Default'`).
 * Tên và SĐT của tài khoản đó không phải của khách thật, không nên hiển thị.
 */
export const isWalkInCustomer = (
  owner: Pick<IOrderOwner, 'firstName'> | null | undefined,
): boolean => !owner || owner.firstName === 'Default'

/** Tách nhóm số điện thoại VN cho dễ đọc: 0384940010 → 0384 940 010. Chuỗi lạ giữ nguyên. */
export const formatPhoneNumber = (phone: string): string => {
  const digits = phone.replace(/\s/g, '')
  // 10 số → 4-3-3, 11 số → 4-3-4
  if (!/^0\d{9,10}$/.test(digits)) return phone
  return `${digits.slice(0, 4)} ${digits.slice(4, 7)} ${digits.slice(7)}`
}
