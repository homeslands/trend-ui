import type { ReactNode } from 'react'

import { cn } from '@/lib/utils'

export type PillTone = 'ok' | 'warn' | 'info' | 'danger' | 'danger-solid' | 'mute'

const TONE: Record<PillTone, string> = {
  ok: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
  warn: 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
  info: 'bg-sky-500/15 text-sky-700 dark:text-sky-300',
  danger: 'bg-destructive/15 text-destructive',
  // cần khách xử lý (vd. chưa xác thực): nền đỏ đặc, chữ trắng
  'danger-solid': 'bg-destructive text-destructive-foreground',
  mute: 'bg-muted text-muted-foreground',
}

/** Màu chữ cho số dương (+) dùng chung các danh sách giao dịch */
export const POSITIVE_TEXT = 'text-emerald-600 dark:text-emerald-400'

export function StatusPill({ tone, children, className }: { tone: PillTone; children: ReactNode; className?: string }) {
  return (
    <span
      data-tone={tone}
      className={cn(
        'inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold',
        TONE[tone],
        className,
      )}
    >
      {children}
    </span>
  )
}
