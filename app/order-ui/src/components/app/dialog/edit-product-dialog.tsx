import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui'
import DiscardChangesDialog from './discard-changes-dialog'
import EditProductWizard from '@/components/app/form/edit-product-wizard/edit-product-wizard'
import { cn } from '@/lib/utils'
import { useUserStore } from '@/stores'
import type { IProduct } from '@/types'
import { canUpdateProduct } from '@/utils/create-product-wizard'

interface IEditProductDialogProps {
  product: IProduct
  // Bước mở đầu: "Cập nhật món ăn" → Thông tin, "Tải hình ảnh" → Ảnh
  initialStep: 'info' | 'images'
  // Nút mở dialog (giữ kiểu nút của từng nơi gọi)
  trigger: ReactNode
}

export default function EditProductDialog({
  product,
  initialStep,
  trigger,
}: IEditProductDialogProps) {
  const { t } = useTranslation(['product'])
  const [isOpen, setIsOpen] = useState(false)
  // Wizard báo đang lưu → không cho đóng
  const [busy, setBusy] = useState(false)
  // Wizard báo có thay đổi chưa lưu → đóng phải hỏi lại
  const [dirty, setDirty] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)
  // Vai trò chỉ được sửa ảnh (wizard chỉ còn bước Ảnh) → tiêu đề nói rõ
  const canUpdate = canUpdateProduct(useUserStore((s) => s.userInfo?.role?.name))

  // Wizard bị gỡ khi đóng nên không báo lại: tự đặt lại trạng thái
  const close = () => {
    setConfirmOpen(false)
    setBusy(false)
    setDirty(false)
    setIsOpen(false)
  }

  // Mọi cách đóng (bấm ra ngoài, Esc, ✕, Huỷ) đi qua đây
  const requestClose = () => {
    if (busy) return
    if (dirty) {
      setConfirmOpen(true)
      return
    }
    close()
  }

  const handleOpenChange = (open: boolean) => {
    if (open) setIsOpen(true)
    else requestClose()
  }

  return (
    <>
      <Dialog open={isOpen} onOpenChange={handleOpenChange}>
        <DialogTrigger asChild>{trigger}</DialogTrigger>
        <DialogContent
          className={cn(
            'flex max-h-[90vh] w-[calc(100%-2rem)] max-w-2xl flex-col gap-4 rounded-lg p-5 sm:p-6',
            // Giấu nút ✕ mặc định khi không được đóng
            busy && '[&>button]:hidden',
          )}
          onEscapeKeyDown={(e) => {
            e.preventDefault()
            requestClose()
          }}
          onPointerDownOutside={(e) => {
            e.preventDefault()
            requestClose()
          }}
          // Focus ra ngoài (không phải bấm) thì bỏ qua, không đóng
          onInteractOutside={(e) => e.preventDefault()}
        >
          <DialogHeader className="pr-6 text-left">
            <DialogTitle>
              {t(canUpdate ? 'product.editTitle' : 'product.editImagesTitle')}
            </DialogTitle>
            <DialogDescription className="break-words">
              {t('product.editDescription', {
                name: product.name,
                catalog: product.catalog?.name ?? '',
              })}
            </DialogDescription>
          </DialogHeader>
          <EditProductWizard
            product={product}
            initialStep={initialStep}
            onClose={requestClose}
            onDone={close}
            onBusyChange={setBusy}
            onDirtyChange={setDirty}
          />
        </DialogContent>
      </Dialog>

      <DiscardChangesDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title={t('product.updateDiscardTitle')}
        description={t('product.updateDiscardDescription')}
        continueLabel={t('product.updateDiscardContinue')}
        discardLabel={t('product.wizardDiscardConfirm')}
        onDiscard={close}
      />
    </>
  )
}
