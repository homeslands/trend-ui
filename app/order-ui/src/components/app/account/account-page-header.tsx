import type { ReactNode } from 'react'

import { DESKTOP_ACCOUNT_QUERY, useMediaQuery } from '@/hooks'

/** Đầu trang mục: desktop có tiêu đề + mô tả + nút; nhỏ hơn chỉ còn nút (tên mục ở thanh trên) */
export function AccountPageHeader({
  title,
  description,
  actions,
}: {
  title: string
  description?: string
  actions?: ReactNode
}) {
  const isDesktop = useMediaQuery(DESKTOP_ACCOUNT_QUERY)
  if (!isDesktop && !actions) return null
  return (
    <div className="flex flex-wrap items-end gap-x-4 gap-y-2">
      {isDesktop && (
        <div className="min-w-0 flex-1">
          <h2 className="text-xl font-semibold [text-wrap:balance]">{title}</h2>
          {description && <p className="mt-0.5 text-sm text-muted-foreground">{description}</p>}
        </div>
      )}
      {actions && <div className="ml-auto flex flex-wrap justify-end gap-2">{actions}</div>}
    </div>
  )
}
