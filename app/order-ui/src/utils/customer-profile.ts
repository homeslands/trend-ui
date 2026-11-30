import { PointTransactionObjectType } from '@/constants'

type NameParts = { firstName?: string | null; lastName?: string | null } | null | undefined

const nameParts = (user: NameParts): string[] =>
  [user?.firstName, user?.lastName]
    .map((part) => part?.trim() ?? '')
    .filter(Boolean)

/** Tên hiển thị của khách: tên rồi họ (như trước), bỏ phần rỗng — không bao giờ ra "undefined" */
export const formatCustomerName = (user: NameParts): string =>
  nameParts(user).join(' ')

/** Chữ viết tắt cho ảnh mặc định: chữ đầu của tên và họ, viết hoa */
export const getNameInitials = (user: NameParts): string =>
  nameParts(user)
    .map((part) => part.charAt(0).toUpperCase())
    .join('')

export type PointTransactionIconKind = 'gift' | 'order' | 'other'

/** Loại icon của giao dịch xu: thẻ quà / đơn mua thẻ → quà, đơn món → đơn, còn lại → chung */
export const getPointTransactionIconKind = (
  objectType?: PointTransactionObjectType | string | null,
): PointTransactionIconKind => {
  if (
    objectType === PointTransactionObjectType.GIFT_CARD ||
    objectType === PointTransactionObjectType.CARD_ORDER
  )
    return 'gift'
  if (objectType === PointTransactionObjectType.ORDER) return 'order'
  return 'other'
}
