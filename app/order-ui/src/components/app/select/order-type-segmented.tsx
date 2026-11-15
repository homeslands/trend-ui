import { useTranslation } from 'react-i18next'

import { useAvailableOrderTypes } from '@/hooks'
import { cn } from '@/lib/utils'

/**
 * Chọn loại đơn bằng nút bấm một lần (Tại quán · Mang đi · Giao hàng) thay cho dropdown.
 * Cùng logic khoá tính năng / điều kiện giao hàng với OrderTypeSelect (useAvailableOrderTypes).
 */
export default function OrderTypeSegmented() {
  const { t } = useTranslation('menu')
  const { orderTypes, selectedType, selectOrderType } = useAvailableOrderTypes()

  return (
    <div
      role="radiogroup"
      aria-label={t('menu.selectOrderType')}
      className="flex gap-1 p-1 rounded-lg bg-muted"
    >
      {orderTypes.map((type) => {
        const active = type.value === selectedType?.value
        return (
          <button
            key={type.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => selectOrderType(type.value)}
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
