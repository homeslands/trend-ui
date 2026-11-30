import type { ReactNode } from 'react'

import { cn } from '@/lib/utils'
import { POSITIVE_TEXT } from './status-pill'

/** 1–3 số tóm tắt trong một thẻ, dòng ghi chú tuỳ chọn ở dưới */
export function SummaryStats({
  items,
  note,
}: {
  items: { label: string; value: ReactNode; tone?: 'plus' }[]
  note?: ReactNode
}) {
  return (
    <section className="overflow-hidden rounded-xl border bg-card">
      <div className={cn('grid divide-x', items.length === 1 ? 'grid-cols-1' : items.length === 2 ? 'grid-cols-2' : 'grid-cols-3')}>
        {items.map((item) => (
          <div key={item.label} className="min-w-0 px-4 py-3">
            <div className="text-xs text-muted-foreground">{item.label}</div>
            <div className={cn('text-base font-bold tabular-nums [overflow-wrap:anywhere] sm:text-lg', item.tone === 'plus' && POSITIVE_TEXT)}>
              {item.value}
            </div>
          </div>
        ))}
      </div>
      {note && <div className="divider-inset px-4 py-2.5 text-[13px] text-muted-foreground">{note}</div>}
    </section>
  )
}
