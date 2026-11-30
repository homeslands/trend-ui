import { useTranslation } from 'react-i18next'

import { useAvailableOrderTypes } from '@/hooks'
import { cn } from '@/lib/utils'
import { OrderTypeEnum } from '@/types'

interface IOrderTypeSegmentedControlProps {
  orderTypes: { value: OrderTypeEnum; label: string }[]
  value?: string
  onChange: (value: OrderTypeEnum) => void
}

/**
 * Hàng nút chọn loại đơn (chỉ phần giao diện). Dùng chung cho giỏ tạo đơn và màn sửa đơn —
 * mỗi nơi tự tính danh sách loại đơn được phép và tự lưu loại đã chọn.
 */
export function OrderTypeSegmentedControl({ orderTypes, value, onChange }: IOrderTypeSegmentedControlProps) {
  const { t } = useTranslation('menu')

  return (
    <div
      role="radiogroup"
      aria-label={t('menu.selectOrderType')}
      className="flex gap-1 p-1 rounded-lg bg-muted"
    >
      {orderTypes.map((type) => {
        const active = type.value === value
        return (
          <button
            key={type.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(type.value)}
            className={cn(
              'flex-1 h-9 rounded-md text-sm font-semibold transition-colors',
              active
                ? 'bg-background text-foreground shadow-sm'
                : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {type.label}
          </button>
        )
      })}
    </div>
  )
}

/**
 * Chọn loại đơn bằng nút bấm một lần (Tại quán · Mang đi · Giao hàng) thay cho dropdown.
 * Cùng logic khoá tính năng / điều kiện giao hàng với OrderTypeSelect (useAvailableOrderTypes).
 */
export default function OrderTypeSegmented() {
  const { orderTypes, selectedType, selectOrderType } = useAvailableOrderTypes()

  return (
    <OrderTypeSegmentedControl
      orderTypes={orderTypes}
      value={selectedType?.value}
      onChange={selectOrderType}
    />
  )
}
