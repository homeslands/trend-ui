import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { Skeleton } from '@/components/ui'

export interface KeyValueItem {
  label: string
  value?: ReactNode
  /** Hiện cạnh "Chưa có" khi giá trị rỗng (vd. "Thêm địa chỉ") */
  emptyAction?: ReactNode
}

const isEmpty = (v: ReactNode) => v === undefined || v === null || v === ''

/** Nhãn – giá trị dạng chữ (không dùng ô nhập bị khoá); desktop 2 cột, hẹp thì xếp dọc */
export function KeyValueList({ items, loading = false }: { items: KeyValueItem[]; loading?: boolean }) {
  const { t } = useTranslation(['profile'])
  return (
    // đang tải: thanh xám thay giá trị (không hiện "Chưa có" giả)
    <dl aria-busy={loading || undefined}>
      {items.map(({ label, value, emptyAction }) => (
        <div key={label} className="divider-inset flex flex-col gap-0.5 px-4 py-3 sm:grid sm:grid-cols-[150px_minmax(0,1fr)] sm:gap-3">
          <dt className="text-sm text-muted-foreground">{label}</dt>
          <dd className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 break-words">
            {loading ? (
              <Skeleton className="my-1 h-4 w-40 max-w-full" />
            ) : isEmpty(value) ? (
              <>
                <span className="italic text-muted-foreground">{t('profile.account.common.empty')}</span>
                {emptyAction}
              </>
            ) : (
              value
            )}
          </dd>
        </div>
      ))}
    </dl>
  )
}
