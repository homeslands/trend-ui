import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Loader2, TriangleAlert } from 'lucide-react'

import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  ScrollArea,
} from '@/components/ui'
import { bulkDeleteMenuItems } from '@/api'
import { MENU_ITEM_MUTATION_KEY } from '@/hooks'
import { IBulkMenuItemsRequest } from '@/types'
import {
  MENU_ITEMS_NOT_IN_MENU_CODE,
  getErrorMessageKey,
  getMenuDeltaApiError,
  runBulkMenuItemsInChunks,
  showToast,
} from '@/utils'

export interface IBulkDeleteMenuItem {
  slug: string
  name: string
}

export interface IBulkDeleteMenuItemsResult {
  deleted: string[]
  failed: string[]
}

interface IBulkDeleteMenuItemsDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Thực đơn chứa các món (BE kiểm tra mọi món thuộc thực đơn này) */
  menuSlug: string
  items: IBulkDeleteMenuItem[]
  /** Gọi khi xoá xong hết (rồi đóng) hoặc khi đóng lúc mới xoá được một phần */
  onFinished: (result: IBulkDeleteMenuItemsResult) => void
}

type DeleteError = { code?: number; message?: string }

/**
 * Xác nhận xoá nhiều món → một request DELETE /menu-item/bulk (≤ 200 món mỗi lô; BE xoá
 * hết hoặc không xoá món nào). Lỗi: dialog vẫn mở, hiện lỗi ngay trong dialog, bấm lại để thử.
 */
export default function BulkDeleteMenuItemsDialog({
  open,
  onOpenChange,
  menuSlug,
  items,
  onFinished,
}: IBulkDeleteMenuItemsDialogProps) {
  const { t } = useTranslation(['menu', 'common', 'toast'])
  const queryClient = useQueryClient()
  // Cùng khoá với các hook thêm / sửa / xoá món (thanh nhắc đồng bộ); lỗi hiện ngay trong
  // dialog nên tắt toast lỗi chung
  const { mutateAsync: removeItems } = useMutation({
    mutationKey: MENU_ITEM_MUTATION_KEY,
    mutationFn: (req: IBulkMenuItemsRequest) => bulkDeleteMenuItems(req),
    meta: { ignoreGlobalError: true },
  })

  const [isDeleting, setIsDeleting] = useState(false)
  const [error, setError] = useState<DeleteError | null>(null)
  // Món đã xoá ở các lô trước (chỉ khi > 200 món và một lô sau lỗi)
  const [deleted, setDeleted] = useState<Set<string>>(() => new Set())
  const runningRef = useRef(false)

  // Đóng → về trạng thái đầu cho lần mở sau
  useEffect(() => {
    if (open) return
    setIsDeleting(false)
    setError(null)
    setDeleted(new Set())
  }, [open])

  const pending = items.filter((item) => !deleted.has(item.slug))
  const total = pending.length

  const finish = (deletedSlugs: string[], failed: string[]) => {
    queryClient.invalidateQueries({ queryKey: ['specific-menu'] })
    onFinished({ deleted: deletedSlugs, failed })
    onOpenChange(false)
  }

  // Mọi cách đóng (Esc, ✕, bấm ra ngoài, nút) đi qua đây
  const handleOpenChange = (next: boolean) => {
    if (runningRef.current) return
    if (!next && deleted.size > 0) {
      finish(
        [...deleted],
        pending.map((item) => item.slug),
      )
      return
    }
    onOpenChange(next)
  }

  const blockWhileRunning = (e: Event) => {
    if (runningRef.current) e.preventDefault()
  }

  const handleConfirm = async () => {
    if (runningRef.current || pending.length === 0) return
    runningRef.current = true
    setIsDeleting(true)
    setError(null)
    try {
      const result = await runBulkMenuItemsInChunks(
        pending.map((item) => item.slug),
        (chunk) => removeItems({ menuSlug, menuItemSlugs: chunk }),
      )
      const allDeleted = [...deleted, ...result.done]
      if (!result.error) {
        showToast(t('menu.bulkDeleteSuccess', { count: allDeleted.length }))
        runningRef.current = false
        finish(allDeleted, [])
        return
      }
      if (result.done.length > 0) setDeleted(new Set(allDeleted))
      const apiError = getMenuDeltaApiError(result.error)
      setError(apiError)
      // Có món đã bị xoá ở nơi khác → tải lại chi tiết; trang tự bỏ món đó khỏi lựa chọn
      if (apiError.code === MENU_ITEMS_NOT_IN_MENU_CODE) {
        queryClient.invalidateQueries({ queryKey: ['specific-menu'] })
      }
    } finally {
      runningRef.current = false
      setIsDeleting(false)
    }
  }

  const errorText = (e: DeleteError) => {
    const key = getErrorMessageKey(e.code)
    if (key) return t(key, { ns: 'toast' })
    return e.message?.trim() || t('toast.requestFailed', { ns: 'toast' })
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        className="flex max-h-[90vh] w-[calc(100%-2rem)] max-w-lg flex-col gap-4 rounded-lg"
        onEscapeKeyDown={blockWhileRunning}
        onPointerDownOutside={blockWhileRunning}
        onInteractOutside={blockWhileRunning}
      >
        <DialogHeader className="pr-6 text-left">
          <DialogTitle className="flex items-center gap-2 border-b border-destructive pb-4 text-destructive">
            <TriangleAlert className="h-6 w-6 shrink-0" />
            {t('menu.bulkDeleteTitle', { count: total })}
          </DialogTitle>
          <DialogDescription className="rounded-md bg-red-100 p-2 text-destructive dark:bg-transparent">
            {t('menu.bulkDeleteNote')}
          </DialogDescription>
        </DialogHeader>

        {/* Hiện đủ tên mọi món sẽ xoá; danh sách dài thì cuộn (giới hạn cao ở viewport) */}
        <ScrollArea className="min-h-0 [&>[data-radix-scroll-area-viewport]]:max-h-[40vh]">
          <ul className="flex list-disc flex-col gap-1 pl-5 pr-3 text-sm">
            {pending.map((item) => (
              <li key={item.slug} className="break-words font-medium">
                {item.name}
              </li>
            ))}
          </ul>
        </ScrollArea>

        {error && (
          <div
            role="alert"
            className="flex flex-col gap-1 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive"
          >
            {deleted.size > 0 && (
              <span className="font-semibold">
                {t('menu.bulkDeleteResultDone', {
                  done: deleted.size,
                  total: deleted.size + total,
                })}
              </span>
            )}
            <span>{errorText(error)}</span>
          </div>
        )}

        <DialogFooter className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button
            variant="outline"
            disabled={isDeleting}
            onClick={() => handleOpenChange(false)}
          >
            {deleted.size > 0 ? t('menu.close') : t('menu.stockEditCancel')}
          </Button>
          <Button
            variant="destructive"
            disabled={isDeleting || total === 0}
            aria-busy={isDeleting}
            onClick={handleConfirm}
          >
            {isDeleting && (
              <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" />
            )}
            {isDeleting
              ? t('menu.bulkDeleteRunning', { count: total })
              : error
                ? t('menu.bulkDeleteRetry', { count: total })
                : t('menu.bulkDeleteButton', { count: total })}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
