import { useCallback, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { PlusCircledIcon } from '@radix-ui/react-icons'

import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui'
import DiscardChangesDialog from './discard-changes-dialog'

import { CloneMenuForm, CloneMenuInitialSelection } from '@/components/app/form'
import { useMenuClock } from '@/hooks'
import { useBranchStore, useUserStore } from '@/stores'
import { IMenu } from '@/types'
import { canUseMenuSync, countMenuProducts, getCloneMenuLabel } from '@/utils'

interface ICreateMenuDialogProps {
  /** Có giá trị khi mở từ "Nhân bản thực đơn" của một dòng */
  sourceMenu?: IMenu
  trigger?: React.ReactNode
  /** Điều khiển từ ngoài; không truyền thì dialog tự quản (mở bằng nút) */
  open?: boolean
  onOpenChange?: (open: boolean) => void
  /** Mở sẵn loại + ngày / thứ (vẫn bắt đầu ở bước 1) */
  initialSelection?: CloneMenuInitialSelection
}

export default function CreateMenuDialog({
  sourceMenu,
  trigger,
  open,
  onOpenChange,
  initialSelection,
}: ICreateMenuDialogProps) {
  const { t } = useTranslation(['menu', 'common'])
  const { userInfo } = useUserStore()
  const { branch } = useBranchStore()
  // hôm nay theo giờ server (múi giờ VN) — để ghi "(hôm nay)" cho nguồn
  const { today } = useMenuClock()
  const isControlled = open !== undefined
  const [uncontrolledOpen, setUncontrolledOpen] = useState(false)
  const isOpen = isControlled ? open : uncontrolledOpen
  const setIsOpen = useCallback(
    (next: boolean) => {
      if (!isControlled) setUncontrolledOpen(next)
      onOpenChange?.(next)
    },
    [isControlled, onOpenChange],
  )
  // Đang gửi / đang tạo lần lượt → không cho đóng (Esc, ✕, bấm ra ngoài)
  const [isBusy, setIsBusy] = useState(false)
  // Role khác Manager / Admin: vẫn dùng form này, phần ③ chỉ có "Bắt đầu trống"
  const canCopy = canUseMenuSync(userInfo?.role?.name)
  const isDuplicate = canCopy && !!sourceMenu
  const branchSlug =
    sourceMenu?.branch?.slug ?? branch?.slug ?? userInfo?.branch?.slug ?? ''

  // Đã đổi lựa chọn (loại / món / nguồn / ngày / thứ) → đóng giữa chừng phải hỏi lại
  const [isDirty, setIsDirty] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)

  // Mọi cách đóng (Esc, ✕, bấm ra ngoài, "Hủy") đi qua đây
  const requestClose = () => {
    if (isBusy) return
    if (isDirty) {
      setConfirmOpen(true)
      return
    }
    setIsOpen(false)
  }

  const handleOpenChange = (next: boolean) => {
    if (next) setIsOpen(true)
    else requestClose()
  }

  const handleDone = useCallback(() => {
    setIsBusy(false)
    setIsDirty(false)
    setConfirmOpen(false)
    setIsOpen(false)
  }, [setIsOpen])

  const discard = () => {
    setConfirmOpen(false)
    setIsDirty(false)
    setIsOpen(false)
  }

  const blockWhileBusy = (e: Event) => {
    if (isBusy) e.preventDefault()
  }

  return (
    <>
      <Dialog open={isOpen} onOpenChange={handleOpenChange}>
        {/* Điều khiển từ ngoài mà không truyền nút → không có nút mở */}
        {(trigger || !isControlled) && (
          <DialogTrigger asChild>
            {trigger ?? (
              <Button className="gap-1 text-xs" onClick={() => setIsOpen(true)}>
                <PlusCircledIcon className="icon" />
                {t('menu.create')}
              </Button>
            )}
          </DialogTrigger>
        )}
        <DialogContent
          className="flex max-h-[90vh] w-[calc(100vw-2rem)] max-w-3xl flex-col gap-4 rounded-md px-4 sm:h-[min(720px,90vh)] sm:px-6"
          onEscapeKeyDown={blockWhileBusy}
          onPointerDownOutside={blockWhileBusy}
          onInteractOutside={blockWhileBusy}
        >
          {/* Desktop cao cố định (không nhảy giữa các bước), điện thoại tối đa 90vh:
            tiêu đề, thanh bước và chân đứng yên, thân bước cuộn bên trong */}
          <DialogHeader className="pr-6 text-left">
            <DialogTitle>
              {isDuplicate ? t('menu.cloneTitle') : t('menu.create')}
            </DialogTitle>
            <DialogDescription>
              {isDuplicate
                ? t('menu.cloneDuplicateDescription', {
                    source: getCloneMenuLabel(sourceMenu, t, today),
                    count: countMenuProducts(sourceMenu),
                  })
                : t('menu.cloneCreateDescription')}
            </DialogDescription>
          </DialogHeader>
          <CloneMenuForm
            branchSlug={branchSlug}
            lockedSource={isDuplicate ? sourceMenu : undefined}
            canCopy={canCopy}
            onDone={handleDone}
            onBusyChange={setIsBusy}
            onDirtyChange={setIsDirty}
            onCancel={requestClose}
            initialSelection={initialSelection}
          />
        </DialogContent>
      </Dialog>
      <DiscardChangesDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title={t('menu.wizardDiscardTitle')}
        description={t('menu.wizardDiscardDescription')}
        continueLabel={t('menu.wizardDiscardContinue')}
        discardLabel={t('menu.wizardDiscardConfirm')}
        onDiscard={discard}
      />
    </>
  )
}
