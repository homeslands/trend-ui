import type { ReactNode } from 'react'

import { cn } from '@/lib/utils'

export interface FilterChipOption<T extends string> {
  value: T
  label: string
  count?: number
}

/** Nhóm chip lọc (một lựa chọn); trên điện thoại cuộn ngang, không xuống dòng */
export function FilterChips<T extends string>({
  value,
  options,
  onChange,
  ariaLabel,
  inline = false,
}: {
  value: T
  options: FilterChipOption<T>[]
  onChange: (value: T) => void
  ariaLabel: string
  /** nằm cạnh nút khác (FilterBar): chỉ tràn mép phải khi cuộn */
  inline?: boolean
}) {
  return (
    <div
      className={cn(
        'overflow-x-auto [scrollbar-width:none]',
        inline ? '-mr-4 pr-4 lg:mr-0 lg:pr-0' : '-mx-4 px-4 lg:mx-0 lg:px-0',
      )}
    >
      <div role="group" aria-label={ariaLabel} className="flex w-max gap-1.5">
        {options.map((o) => {
          const active = o.value === value
          return (
            <button
              key={o.value}
              type="button"
              aria-pressed={active}
              onClick={() => onChange(o.value)}
              className={cn(
                'whitespace-nowrap rounded-full border px-3 py-1 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
                active ? 'border-foreground bg-foreground text-background' : 'bg-card hover:bg-muted',
              )}
            >
              {o.label}
              {o.count !== undefined && <span className="ml-1 tabular-nums opacity-70">{o.count}</span>}
            </button>
          )
        })}
      </div>
    </div>
  )
}

/** Thanh lọc: nút thời gian (ô chọn) | vạch ngăn | chip lọc loại / trạng thái — hai nhóm nhìn khác nhau */
export function FilterBar({ period, children }: { period: ReactNode; children: ReactNode }) {
  return (
    <div className="flex items-center gap-2.5">
      {period}
      <span className="h-5 w-px shrink-0 bg-border" aria-hidden="true" />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  )
}
