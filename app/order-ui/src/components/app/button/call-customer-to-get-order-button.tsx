import { BellRing, Loader2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui'
import { useCallCustomerToGetOrder } from '@/hooks'
import { showToast } from '@/utils'
import { cn } from '@/lib/utils'

interface ICallCustomerToGetOrderButtonProps {
  orderSlug: string
  label: string
  // Chỉ hiện icon; label vẫn là tên đọc được (aria-label) và tooltip
  iconOnly?: boolean
  className?: string
  onSuccess?: () => void
}

/**
 * Mỗi dòng của bảng phải giữ mutation riêng. Trước đây cột dùng chung một
 * `useCallCustomerToGetOrder()` cho cả bảng, nên `isPending` không biết đang gọi
 * cho đơn nào: bấm một dòng là mọi nút cùng quay loading và bị khoá.
 * Đừng gom lại về một hook ở cấp cột — kể cả so `variables === slug` cũng sai,
 * vì mutation chỉ theo dõi lần gọi cuối, bấm nhanh hai dòng là dòng đầu nhả sớm.
 */
export default function CallCustomerToGetOrderButton({
  orderSlug,
  label,
  iconOnly = false,
  className,
  onSuccess,
}: ICallCustomerToGetOrderButtonProps) {
  const { t: tToast } = useTranslation('toast')
  const { mutate: callCustomerToGetOrder, isPending } =
    useCallCustomerToGetOrder()

  return (
    <Button
      variant="outline"
      disabled={isPending}
      className={cn(iconOnly ? 'p-0 w-9 h-9' : 'text-xs xl:text-sm', className)}
      aria-label={iconOnly ? label : undefined}
      title={iconOnly ? label : undefined}
      onClick={(e) => {
        e.stopPropagation()
        callCustomerToGetOrder(orderSlug, {
          onSuccess: () => {
            showToast(tToast('toast.callCustomerToGetOrderSuccess'))
            onSuccess?.()
          },
        })
      }}
    >
      {isPending ? (
        <Loader2 className={iconOnly ? 'w-4 h-4 animate-spin' : 'mr-2 animate-spin'} />
      ) : (
        <BellRing className="w-4 h-4" />
      )}
      {!iconOnly && label}
    </Button>
  )
}
