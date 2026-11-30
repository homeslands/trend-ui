import type { ReactNode } from 'react'

import { cn } from '@/lib/utils'

/** Nhóm nội dung: thẻ có tiêu đề nhỏ + nút tuỳ chọn bên phải */
export function AccountSection({
  title,
  action,
  children,
  bare,
  className,
}: {
  title?: string
  action?: ReactNode
  children: ReactNode
  bare?: boolean
  className?: string
}) {
  return (
    <section className={cn(!bare && 'overflow-hidden rounded-xl border bg-card', className)}>
      {(title || action) && (
        <div className={cn('flex min-h-11 items-center gap-2 px-4 py-2', !bare && 'divider-inset-b')}>
          {title && <h3 className="text-[13px] font-semibold tracking-wide text-muted-foreground">{title}</h3>}
          {action && <div className="ml-auto">{action}</div>}
        </div>
      )}
      {children}
    </section>
  )
}
