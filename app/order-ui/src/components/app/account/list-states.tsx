import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { Button, Skeleton } from '@/components/ui'

export function ListSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div aria-busy="true" className="flex flex-col">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="divider-inset flex items-center gap-3 px-4 py-3 [--divider-inset:64px]">
          <Skeleton className="h-9 w-9 rounded-lg" />
          <div className="flex flex-1 flex-col gap-2">
            <Skeleton className="h-3.5 w-3/5" />
            <Skeleton className="h-3 w-2/5" />
          </div>
          <Skeleton className="h-4 w-16" />
        </div>
      ))}
    </div>
  )
}

export function EmptyState({ icon, title, hint, action }: { icon: ReactNode; title: string; hint?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 px-6 py-10 text-center">
      <span className="grid h-12 w-12 place-items-center rounded-full bg-muted text-muted-foreground">{icon}</span>
      <b>{title}</b>
      {hint && <span className="max-w-[34ch] text-sm text-muted-foreground">{hint}</span>}
      {action && <div className="mt-1">{action}</div>}
    </div>
  )
}

export function ErrorState({ message, onRetry }: { message: string; onRetry: () => void }) {
  const { t } = useTranslation(['profile'])
  return (
    <div role="alert" className="flex flex-wrap items-center gap-3 px-4 py-4 text-sm text-destructive">
      <span className="flex-1">{message}</span>
      <Button type="button" size="sm" variant="outline" onClick={onRetry}>
        {t('profile.account.common.retry')}
      </Button>
    </div>
  )
}
