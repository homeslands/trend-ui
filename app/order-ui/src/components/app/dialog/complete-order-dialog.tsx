import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { CircleCheckBig, Loader2, TriangleAlert } from 'lucide-react'

import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui'
import { useCompleteOrder } from '@/hooks'
import { IOrder } from '@/types'
import { showToast } from '@/utils'
import { cn } from '@/lib/utils'

interface ICompleteOrderDialogProps {
  order: IOrder
  // Bảng dùng nút outline nhỏ; chân sheet chi tiết dùng nút chính, to
  triggerVariant?: 'outline' | 'default'
  triggerClassName?: string
}

/**
 * Mỗi dòng giữ mutation riêng (xem CallCustomerToGetOrderButton): dùng chung một
 * hook ở cấp cột thì bấm một dòng là mọi dòng cùng quay loading.
 */
export default function CompleteOrderDialog({
  order,
  triggerVariant = 'outline',
  triggerClassName,
}: ICompleteOrderDialogProps) {
  const queryClient = useQueryClient()
  const { t } = useTranslation(['menu'])
  const { t: tCommon } = useTranslation('common')
  const { t: tToast } = useTranslation('toast')
  const [isOpen, setIsOpen] = useState(false)
  const { mutate: completeOrder, isPending } = useCompleteOrder()

  const handleSubmit = () => {
    completeOrder(order.slug, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: ['orders'] })
        queryClient.invalidateQueries({ queryKey: ['order', order.slug] })
        setIsOpen(false)
        showToast(tToast('toast.completeOrderSuccess'))
      },
    })
  }

  return (
    <Dialog open={isOpen} onOpenChange={setIsOpen}>
      <DialogTrigger asChild>
        <Button variant={triggerVariant} className={cn('text-xs xl:text-sm', triggerClassName)}>
          <CircleCheckBig className="w-4 h-4" />
          {t('order.completeOrder')}
        </Button>
      </DialogTrigger>

      <DialogContent className="max-w-[22rem] rounded-md px-6 sm:max-w-[32rem]">
        <DialogHeader>
          <DialogTitle className="pb-4 border-b border-primary text-primary">
            <div className="flex gap-2 items-center">
              <TriangleAlert className="w-6 h-6" />
              {t('order.completeOrder')}
            </div>
          </DialogTitle>
          <DialogDescription className="p-2 rounded-md bg-primary/10 text-primary">
            {tCommon('common.deleteNote')}
          </DialogDescription>
          <div className="py-4 text-sm text-muted-foreground">
            {t('order.confirmCompleteOrder', {
              referenceNumber: order.referenceNumber ?? '',
            })}
          </div>
        </DialogHeader>
        <DialogFooter className="flex flex-row gap-2 justify-center">
          <Button
            variant="outline"
            onClick={() => setIsOpen(false)}
            className="border border-gray-300 min-w-24"
          >
            {tCommon('common.cancel')}
          </Button>
          <Button disabled={isPending} onClick={handleSubmit}>
            {isPending && <Loader2 className="mr-2 animate-spin" />}
            {t('order.completeOrder')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
