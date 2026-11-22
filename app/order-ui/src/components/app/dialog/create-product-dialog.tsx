import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui'
import DiscardChangesDialog from './discard-changes-dialog'
import { CreateProductWizard } from '@/components/app/form/create-product-wizard'
import { cn } from '@/lib/utils'

interface CreateProductDialogProps {
  isOpen: boolean
  onOpenChange: (open: boolean) => void
}

export default function CreateProductDialog({
  isOpen,
  onOpenChange,
}: CreateProductDialogProps) {
  const { t } = useTranslation(['product'])
  // Wizard báo đang gửi / lỗi ở bước giá → không cho đóng
  const [busy, setBusy] = useState(false)
  // Wizard báo đang nhập dở → đóng phải hỏi lại
  const [dirty, setDirty] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)

  // Mọi cách đóng (bấm ra ngoài, Esc, ✕, Huỷ) đi qua đây
  const requestClose = () => {
    if (busy) return
    if (dirty) {
      setConfirmOpen(true)
      return
    }
    onOpenChange(false)
  }

  const handleOpenChange = (open: boolean) => {
    if (open) onOpenChange(true)
    else requestClose()
  }

  const discard = () => {
    setConfirmOpen(false)
    onOpenChange(false)
  }

  return (
    <>
      <Dialog open={isOpen} onOpenChange={handleOpenChange}>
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
            <DialogTitle>{t('product.wizardTitle')}</DialogTitle>
            <DialogDescription className="sr-only">
              {t('product.wizardDialogDescription')}
            </DialogDescription>
          </DialogHeader>
          <CreateProductWizard
            onClose={requestClose}
            onBusyChange={setBusy}
            onDirtyChange={setDirty}
          />
        </DialogContent>
      </Dialog>

      <DiscardChangesDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title={t('product.wizardDiscardTitle')}
        description={t('product.wizardDiscardDescription')}
        continueLabel={t('product.wizardDiscardContinue')}
        discardLabel={t('product.wizardDiscardConfirm')}
        onDiscard={discard}
      />
    </>
  )
}
