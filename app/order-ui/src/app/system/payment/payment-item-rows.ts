import { VOUCHER_TYPE } from '@/constants'
import { IOrderDetail, IVoucher } from '@/types'
import { capitalizeFirstLetter } from '@/utils'

export interface IPaymentItemRow {
  key: string
  name: string
  size: string
  note: string
  quantity: number
  unitPrice: number
  originalUnitPrice: number
  showStrike: boolean
}

interface IDisplayItemLike {
  slug: string
  finalPrice?: number
  priceAfterPromotion?: number
  promotionDiscount?: number
}

/**
 * Dòng món hiển thị ở màn thanh toán nhân viên. Gộp các dòng giống hệt nhau (cùng biến
 * thể, cùng ghi chú, cùng đơn giá sau giảm) thành một dòng "n × món" — chỉ để hiển thị,
 * dữ liệu đơn không đổi. Dòng có ghi chú hoặc giá khác (khuyến mãi / voucher) vẫn tách riêng.
 */
export function buildPaymentItemRows(
  orderItems: IOrderDetail[],
  displayItems: IDisplayItemLike[],
  voucher: IVoucher | null | undefined,
): IPaymentItemRow[] {
  const rows: IPaymentItemRow[] = []

  for (const item of orderItems) {
    const isCustom = item?.variant?.product?.isCustomPrice === true
    let unitPrice: number
    let originalUnitPrice: number
    let showStrike = false

    if (isCustom) {
      unitPrice = item.customPrice ?? 0
      originalUnitPrice = unitPrice
    } else {
      const displayItem = displayItems.find((di) => di.slug === item.slug)
      const original = item.variant?.price || 0
      const finalPrice = displayItem?.finalPrice || 0
      const isSamePriceVoucher =
        voucher?.type === VOUCHER_TYPE.SAME_PRICE_PRODUCT &&
        !!voucher?.voucherProducts?.some((vp) => vp.product?.slug === item.variant?.product?.slug)
      const hasPromotionDiscount = (displayItem?.promotionDiscount || 0) > 0
      unitPrice = isSamePriceVoucher
        ? finalPrice
        : hasPromotionDiscount
          ? displayItem?.priceAfterPromotion || 0
          : original
      originalUnitPrice = original
      showStrike = (isSamePriceVoucher || hasPromotionDiscount) && original !== finalPrice
    }

    const note = item.note || ''
    const key = [item.variant?.slug, note, unitPrice, originalUnitPrice, isCustom].join('|')
    const existing = rows.find((row) => row.key === key)
    if (existing) {
      existing.quantity += item.quantity || 0
      continue
    }
    rows.push({
      key,
      name: item.variant?.product?.name ?? '',
      size: capitalizeFirstLetter(item.variant?.size?.name || ''),
      note,
      quantity: item.quantity || 0,
      unitPrice,
      originalUnitPrice,
      showStrike,
    })
  }

  return rows
}
