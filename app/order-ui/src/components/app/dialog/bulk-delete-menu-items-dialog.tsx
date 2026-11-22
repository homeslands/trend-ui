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
import {
  CloneMenuCreateProgress,
  CloneMenuCreateStatus,
  ICloneMenuCreateProgressLabels,
} from '@/components/app/form/clone-menu-create-progress'
import { deleteMenuItem } from '@/api'
import { MENU_ITEM_MUTATION_KEY } from '@/hooks'
import {
  deleteMenuItemsSequentially,
  getErrorMessageKey,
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
  items: IBulkDeleteMenuItem[]
  /** Gọi khi xoá xong hết (rồi đóng) hoặc khi đóng màn kết quả có lỗi */
  onFinished: (result: IBulkDeleteMenuItemsResult) => void
}

type Phase = 'confirm' | 'running' | 'result'
type RowError = { code?: number; message?: string }

const MAX_NAMES = 5

const PROGRESS_LABELS: ICloneMenuCreateProgressLabels = {
  progress: 'menu.bulkDeleteRunning',
  resultDone: 'menu.bulkDeleteResultDone',
  resultFailed: 'menu.bulkDeleteResultFailed',
  statusRunning: 'menu.bulkDeleteStatusRunning',
}

export default function BulkDeleteMenuItemsDialog({
  open,
  onOpenChange,
  items,
  onFinished,
}: IBulkDeleteMenuItemsDialogProps) {
  const { t } = useTranslation(['menu', 'common', 'toast'])
  const queryClient = useQueryClient()
  // Cùng khoá với useDeleteMenuItem (thanh nhắc đồng bộ); lỗi hiện ngay trong
  // dialog nên tắt toast lỗi chung (nếu không mỗi món lỗi — kể cả 113000 — bật một toast)
  const { mutateAsync: removeItem } = useMutation({
    mutationKey: MENU_ITEM_MUTATION_KEY,
    mutationFn: (slug: string) => deleteMenuItem(slug),
    meta: { ignoreGlobalError: true },
  })

  const [phase, setPhase] = useState<Phase>('confirm')
  // Danh sách chốt lúc bấm xoá: cha có thể đổi `items` khi danh sách làm mới
  const [runItems, setRunItems] = useState<IBulkDeleteMenuItem[]>([])
  const [statuses, setStatuses] = useState<
    Record<string, CloneMenuCreateStatus>
  >({})
  const [errors, setErrors] = useState<Record<string, RowError>>({})
  // Số món của lượt đang chạy (lượt đầu: tất cả; thử lại: các món lỗi)
  const [runCount, setRunCount] = useState(0)
  const runningRef = useRef(false)
  const deletedRef = useRef<Set<string>>(new Set())

  // Đóng → về màn xác nhận cho lần mở sau
  useEffect(() => {
    if (open) return
    setPhase('confirm')
    setRunItems([])
    setStatuses({})
    setErrors({})
    deletedRef.current = new Set()
  }, [open])

  const isRunning = phase === 'running'
  const shownItems = phase === 'confirm' ? items : runItems
  const total = shownItems.length
  const failedSlugs = runItems
    .map((i) => i.slug)
    .filter((slug) => statuses[slug] === 'failed')

  const finish = (deleted: string[], failed: string[]) => {
    queryClient.invalidateQueries({ queryKey: ['specific-menu'] })
    onFinished({ deleted, failed })
    onOpenChange(false)
  }

  const closeResult = () => {
    const deleted = runItems
      .map((i) => i.slug)
      .filter((slug) => deletedRef.current.has(slug))
    finish(deleted, failedSlugs)
  }

  // Mọi cách đóng (Esc, ✕, bấm ra ngoài, nút) đi qua đây
  const handleOpenChange = (next: boolean) => {
    if (runningRef.current) return
    if (!next && phase === 'result') {
      closeResult()
      return
    }
    onOpenChange(next)
  }

  const blockWhileRunning = (e: Event) => {
    if (runningRef.current) e.preventDefault()
  }

  const run = async (list: IBulkDeleteMenuItem[], targets: string[]) => {
    if (runningRef.current || targets.length === 0) return
    runningRef.current = true
    setPhase('running')
    setRunCount(targets.length)
    // Món đã xoá ở lượt trước giữ ✓; món lượt này về "Đang chờ"
    setStatuses((prev) => ({
      ...prev,
      ...Object.fromEntries(targets.map((s) => [s, 'pending' as const])),
    }))
    setErrors((prev) => {
      const next = { ...prev }
      for (const slug of targets) delete next[slug]
      return next
    })

    try {
      const { succeeded, failed } = await deleteMenuItemsSequentially(
        targets,
        (slug) => removeItem(slug),
        (slug, status) =>
          setStatuses((prev) => ({ ...prev, [slug]: status })),
      )
      for (const slug of succeeded) deletedRef.current.add(slug)
      runningRef.current = false

      if (failed.length === 0) {
        const deleted = list
          .map((i) => i.slug)
          .filter((slug) => deletedRef.current.has(slug))
        showToast(t('menu.bulkDeleteSuccess', { count: deleted.length }))
        finish(deleted, [])
        return
      }

      setErrors((prev) => ({
        ...prev,
        ...Object.fromEntries(
          failed.map((f) => [f.slug, { code: f.code, message: f.message }]),
        ),
      }))
      setPhase('result')
    } finally {
      runningRef.current = false
    }
  }

  const handleConfirm = () => {
    if (items.length === 0) return
    const list = [...items]
    setRunItems(list)
    run(
      list,
      list.map((i) => i.slug),
    )
  }

  const handleRetry = () => run(runItems, failedSlugs)

  const getErrorText = (error: RowError) => {
    const key = getErrorMessageKey(error.code)
    if (key) return t(key, { ns: 'toast' })
    return error.message?.trim() || t('toast.requestFailed', { ns: 'toast' })
  }

  const processed = runItems.filter(
    (i) => statuses[i.slug] === 'done' || statuses[i.slug] === 'failed',
  ).length
  const hiddenCount = Math.max(items.length - MAX_NAMES, 0)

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
            {/* rời bước xác nhận: tiêu đề trung tính (câu hỏi không còn đúng) */}
            {phase === 'confirm'
              ? t('menu.bulkDeleteTitle', { count: total })
              : t('menu.bulkDeleteButton', { count: total })}
          </DialogTitle>
          <DialogDescription
            className={
              phase === 'confirm'
                ? 'rounded-md bg-red-100 p-2 text-destructive dark:bg-transparent'
                : 'sr-only'
            }
          >
            {t('menu.bulkDeleteNote')}
          </DialogDescription>
        </DialogHeader>

        {phase === 'confirm' ? (
          <div className="flex flex-col gap-1 text-sm">
            <ul className="flex list-disc flex-col gap-1 pl-5">
              {items.slice(0, MAX_NAMES).map((item) => (
                <li key={item.slug} className="break-words font-medium">
                  {item.name}
                </li>
              ))}
            </ul>
            {hiddenCount > 0 && (
              <p className="pl-5 text-muted-foreground">
                {t('menu.bulkDeleteMore', { count: hiddenCount })}
              </p>
            )}
          </div>
        ) : (
          <ScrollArea className="max-h-[50vh] min-h-0">
            <div className="pr-3">
              <CloneMenuCreateProgress
                items={runItems.map((item) => {
                  const error = errors[item.slug]
                  return {
                    key: item.slug,
                    label: item.name,
                    status: statuses[item.slug] ?? 'pending',
                    error: error ? getErrorText(error) : undefined,
                  }
                })}
                done={processed}
                total={runItems.length}
                running={isRunning}
                failed={isRunning ? 0 : failedSlugs.length}
                labels={PROGRESS_LABELS}
              />
            </div>
          </ScrollArea>
        )}

        <DialogFooter className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          {phase === 'result' ? (
            <>
              <Button variant="outline" onClick={closeResult}>
                {t('menu.close')}
              </Button>
              <Button variant="destructive" onClick={handleRetry}>
                {t('menu.bulkDeleteRetry', { count: failedSlugs.length })}
              </Button>
            </>
          ) : (
            <>
              <Button
                variant="outline"
                disabled={isRunning}
                onClick={() => handleOpenChange(false)}
              >
                {t('menu.stockEditCancel')}
              </Button>
              <Button
                variant="destructive"
                disabled={isRunning || items.length === 0}
                onClick={handleConfirm}
              >
                {isRunning && (
                  <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" />
                )}
                {t('menu.bulkDeleteButton', {
                  count: isRunning ? runCount : total,
                })}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
