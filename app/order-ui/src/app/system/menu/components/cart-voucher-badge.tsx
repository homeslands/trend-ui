import { useTranslation } from 'react-i18next'

import { Badge } from '@/components/ui'
import { APPLICABILITY_RULE, VOUCHER_TYPE } from '@/constants'
import { IVoucher } from '@/types'
import { formatCurrency } from '@/utils'

/**
 * Nhãn mô tả voucher đang áp ở chân giỏ ("Giảm 10% khi mua ít nhất 1 món…").
 * Dùng chung cho giỏ tạo đơn và màn sửa đơn của nhân viên.
 */
export function CartVoucherBadge({ voucher }: { voucher: IVoucher }) {
  const { t: tVoucher } = useTranslation(['voucher'])
  const { type, value, applicabilityRule: rule } = voucher

  // Mô tả phần giá trị khuyến mãi
  const discountValueText =
    type === VOUCHER_TYPE.PERCENT_ORDER
      ? tVoucher('voucher.percentDiscount', { value }) // "Giảm {value}%"
      : type === VOUCHER_TYPE.FIXED_VALUE
        ? tVoucher('voucher.fixedDiscount', { value: formatCurrency(value) }) // "Giảm {value}₫"
        : type === VOUCHER_TYPE.SAME_PRICE_PRODUCT
          ? tVoucher('voucher.samePriceProduct', { value: formatCurrency(value) }) // "Đồng giá {value}₫"
          : ''

  // Mô tả điều kiện áp dụng (rule)
  const ruleText =
    rule === APPLICABILITY_RULE.ALL_REQUIRED
      ? tVoucher(
        type === VOUCHER_TYPE.SAME_PRICE_PRODUCT
          ? 'voucher.requireAllSamePrice'
          : type === VOUCHER_TYPE.PERCENT_ORDER
            ? 'voucher.requireAllPercent'
            : 'voucher.requireAllFixed'
      )
      : rule === APPLICABILITY_RULE.AT_LEAST_ONE_REQUIRED
        ? tVoucher(
          type === VOUCHER_TYPE.SAME_PRICE_PRODUCT
            ? 'voucher.requireAtLeastOneSamePrice'
            : type === VOUCHER_TYPE.PERCENT_ORDER
              ? 'voucher.requireAtLeastOnePercent'
              : 'voucher.requireAtLeastOneFixed'
        )
        : ''

  return (
    <Badge variant="outline" className="self-start px-1.5 text-[11px] font-medium border-primary text-primary">
      {`${discountValueText} ${ruleText}`}
    </Badge>
  )
}
