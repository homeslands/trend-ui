import { useTranslation } from 'react-i18next'

import { cn } from '@/lib/utils'
import type { EditProductJobId } from '@/utils/edit-product-wizard'
import { JobDot } from '../create-product-wizard/submit-progress'

type TEditProductJobRowStatus = 'pending' | 'running' | 'done' | 'failed'

const STATUS_KEYS: Record<TEditProductJobRowStatus, string> = {
  pending: 'product.wizardJobStatusPending',
  running: 'product.wizardJobStatusRunning',
  done: 'product.wizardJobStatusDone',
  failed: 'product.wizardJobStatusFailed',
}

interface IEditProductSaveProgressProps {
  jobs: EditProductJobId[]
  statuses: Partial<Record<EditProductJobId, TEditProductJobRowStatus>>
  counts: { remove: number; add: number }
  // Lý do lỗi hiện ở dòng việc bị lỗi
  failedMessage?: string
  // Có nút Thử lại không (403: không có) — quyết định có nhắc "Bấm Thử lại" hay không
  canRetry?: boolean
  // Chưa lưu được phần nào
  nothingSaved?: boolean
}

// Danh sách việc khi lưu sửa món: cùng kiểu dòng việc với tiến trình tạo món
export default function EditProductSaveProgress({
  jobs,
  statuses,
  counts,
  failedMessage,
  canRetry = true,
  nothingSaved = false,
}: IEditProductSaveProgressProps) {
  const { t } = useTranslation(['product'])
  const failed = jobs.some((job) => statuses[job] === 'failed')

  const title = (job: EditProductJobId) => {
    if (job === 'info') return t('product.editJobInfo')
    if (job === 'removeImages')
      return t('product.editJobRemoveImages', { count: counts.remove })
    if (job === 'replaceMain') return t('product.editJobReplaceMain')
    return t('product.editJobAddImages', { count: counts.add })
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm font-semibold">
        {failed ? t('product.editSaveFailed') : t('product.editSaving')}
      </p>
      <ol className="flex flex-col gap-2.5" aria-live="polite">
        {jobs.map((job, i) => {
          const status = statuses[job] ?? 'pending'
          return (
            <li
              key={job}
              className={cn(
                'flex items-start gap-3 rounded-md border px-3 py-2.5 transition-colors',
                status === 'running' && 'border-primary/40',
                status === 'failed' && 'border-destructive bg-destructive/5',
              )}
            >
              <JobDot status={status} index={i} />
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span
                  className={cn(
                    'text-sm font-medium',
                    status === 'pending' && 'text-muted-foreground',
                  )}
                >
                  {title(job)}
                  <span className="sr-only"> · {t(STATUS_KEYS[status])}</span>
                </span>
                {status === 'failed' && (
                  <span className="break-words text-xs text-destructive">
                    {failedMessage ?? t('product.wizardJobFailed')}
                  </span>
                )}
              </div>
            </li>
          )
        })}
      </ol>
      {failed && canRetry && (
        <p className="text-sm text-muted-foreground">
          {nothingSaved
            ? t('product.editSaveFailedNothingSavedHint')
            : t('product.editSaveFailedHint')}
        </p>
      )}
    </div>
  )
}
