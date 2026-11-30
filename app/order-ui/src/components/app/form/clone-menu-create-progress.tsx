import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { Check, CircleAlert, Clock, Loader2 } from 'lucide-react'

import { Progress } from '@/components/ui'
import { cn } from '@/lib/utils'

export type CloneMenuCreateStatus = 'pending' | 'running' | 'done' | 'failed'

export interface ICloneMenuCreateProgressItem {
  key: string
  label: string
  status: CloneMenuCreateStatus
  /** Lý do lỗi đã dịch sẵn (hiện dưới dòng khi `status === 'failed'`) */
  error?: string
}

interface ICloneMenuCreateProgressProps {
  items: ICloneMenuCreateProgressItem[]
  /** Số thực đơn đã xử lý xong (thành công hoặc lỗi) trong lượt đang chạy */
  done: number
  /** Tổng số thực đơn của lượt chạy */
  total: number
  running: boolean
  /** Số thực đơn lỗi của lượt chạy; sau khi chạy, số đã tạo = total − failed */
  failed: number
  /** Khoá dịch thay cho câu "tạo thực đơn" mặc định (vd. xoá nhiều món) */
  labels?: Partial<ICloneMenuCreateProgressLabels>
}

/** Khoá dịch (namespace `menu`); `progress` / `resultDone` nhận done, total, count */
export interface ICloneMenuCreateProgressLabels {
  progress: string
  resultDone: string
  resultFailed: string
  statusRunning: string
}

const DEFAULT_LABELS: ICloneMenuCreateProgressLabels = {
  progress: 'menu.cloneCreateProgress',
  resultDone: 'menu.cloneCreateResultDone',
  resultFailed: 'menu.cloneCreateResultFailed',
  statusRunning: 'menu.cloneCreateStatusRunning',
}

const STATUS_LABEL_KEY: Record<
  Exclude<CloneMenuCreateStatus, 'running'>,
  string
> = {
  pending: 'menu.applyStatusPending',
  done: 'menu.applyStatusDone',
  failed: 'menu.applyStatusFailed',
}

const STATUS_ICON: Record<CloneMenuCreateStatus, JSX.Element> = {
  pending: <Clock className="h-4 w-4 text-muted-foreground" />,
  running: (
    <Loader2 className="h-4 w-4 animate-spin text-primary motion-reduce:animate-none" />
  ),
  done: <Check className="h-4 w-4 text-green-600" />,
  failed: <CircleAlert className="h-4 w-4 text-destructive" />,
}

/**
 * Tiến trình chạy lần lượt (mặc định: tạo nhiều thực đơn) — cùng kiểu dialog
 * "Áp dụng cho thực đơn khác". Đổi câu chữ qua `labels`.
 */
export function CloneMenuCreateProgress({
  items,
  done,
  total,
  running,
  failed,
  labels,
}: ICloneMenuCreateProgressProps) {
  const { t } = useTranslation(['menu'])
  const label = { ...DEFAULT_LABELS, ...labels }
  const rowRefs = useRef<Record<string, HTMLLIElement | null>>({})
  const runningKey = items.find((i) => i.status === 'running')?.key

  // Đưa dòng đang chạy vào tầm nhìn (jsdom không có scrollIntoView)
  useEffect(() => {
    if (!runningKey) return
    rowRefs.current[runningKey]?.scrollIntoView?.({ block: 'nearest' })
  }, [runningKey])

  const succeeded = Math.max(total - failed, 0)
  // Đang chạy: tỷ lệ đã xử lý. Xong: tỷ lệ thành công (không tô đỏ cả thanh)
  const percent =
    total === 0
      ? 0
      : Math.min(
          100,
          Math.round(((running ? done : succeeded) / total) * 100),
        )

  const resultText = [
    t(label.resultDone, { done: succeeded, total, count: total }),
    failed > 0 ? t(label.resultFailed, { count: failed }) : '',
  ]
    .filter(Boolean)
    .join(' · ')

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-2">
        <div
          className="flex items-center justify-between gap-2 text-sm"
          aria-live="polite"
        >
          <span className="font-medium">
            {running ? (
              t(label.progress, { done, total, count: total })
            ) : (
              <>
                {t(label.resultDone, {
                  done: succeeded,
                  total,
                  count: total,
                })}
                {failed > 0 && (
                  <>
                    {' · '}
                    <span className="text-destructive">
                      {t(label.resultFailed, { count: failed })}
                    </span>
                  </>
                )}
              </>
            )}
          </span>
          <span className="tabular-nums text-muted-foreground">
            {percent}%
          </span>
        </div>
        <Progress
          value={percent}
          aria-label={
            running ? t(label.statusRunning) : resultText
          }
          className="h-2"
        />
      </div>

      <ul className="flex flex-col gap-1">
        {items.map((item) => {
          const statusLabel = t(
            item.status === 'running'
              ? label.statusRunning
              : STATUS_LABEL_KEY[item.status],
          )
          return (
            <li
              key={item.key}
              ref={(el) => {
                rowRefs.current[item.key] = el
              }}
              className={cn(
                'flex flex-col gap-1 rounded-md px-2 py-2 text-sm transition-colors',
                item.status === 'running' && 'bg-primary/5',
                item.status === 'failed' && 'bg-destructive/5',
              )}
            >
              <div className="flex items-center gap-3">
                <span
                  className={cn(
                    'min-w-0 flex-1 truncate font-medium',
                    item.status === 'pending' && 'text-muted-foreground',
                  )}
                >
                  {item.label}
                </span>
                <span
                  className="flex shrink-0 items-center"
                  data-status={item.status}
                  title={statusLabel}
                >
                  {STATUS_ICON[item.status]}
                  <span className="sr-only">{statusLabel}</span>
                </span>
              </div>
              {item.status === 'failed' && item.error && (
                <p className="text-xs text-destructive">{item.error}</p>
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}
