import { Check, TriangleAlert } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui'

interface ICartFulfillmentStatusProps {
  isDelivery: boolean
  // Đã chọn bàn / đã đủ thông tin giao
  isReady: boolean
  // Tên bàn hoặc địa chỉ giao (khi đã sẵn sàng)
  label?: string
  // Nút đi tới tab cần điền; bỏ trống thì chỉ hiện trạng thái (vd. màn sửa đơn của khách)
  onGoToTab?: (tab: 'table' | 'delivery') => void
}

/**
 * Dòng bàn / thông tin giao dưới loại đơn (chỉ phần giao diện). Dùng chung cho giỏ tạo đơn và
 * màn sửa đơn; thiếu thì có nút đi thẳng tới tab cần điền.
 */
export function CartFulfillmentStatus({ isDelivery, isReady, label, onGoToTab }: ICartFulfillmentStatusProps) {
  const { t } = useTranslation(['menu'])
  const tab = isDelivery ? 'delivery' : 'table'

  if (isReady) {
    return (
      <div className="flex gap-2 items-center py-1 pr-1 pl-3 rounded-md border min-h-10">
        <Check className="w-4 h-4 text-green-600 shrink-0" aria-hidden="true" />
        <span className="flex-1 min-w-0 text-sm font-semibold truncate" title={label}>{label}</span>
        {onGoToTab && (
          <Button variant="ghost" size="sm" className="font-semibold text-primary" onClick={() => onGoToTab(tab)}>
            {isDelivery ? t('menu.changeDeliveryInfo') : t('menu.changeTable')}
          </Button>
        )}
      </div>
    )
  }

  return (
    <div className="flex gap-2 items-center py-1 pr-1 pl-3 bg-orange-50 rounded-md border border-orange-300 min-h-11 dark:bg-orange-950">
      <TriangleAlert className="w-4 h-4 text-orange-700 shrink-0 dark:text-orange-300" aria-hidden="true" />
      <span className="flex-1 min-w-0 text-sm font-semibold text-orange-800 dark:text-orange-200">
        {isDelivery ? t('menu.deliveryInfoMissing') : t('menu.noSelectedTable')}
      </span>
      {onGoToTab && (
        <Button size="sm" className="text-white" onClick={() => onGoToTab(tab)}>
          {isDelivery ? t('menu.enterDeliveryInfo') : t('menu.selectTable')}
        </Button>
      )}
    </div>
  )
}
