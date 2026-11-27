import type { ReactNode } from 'react'

import { StatusPill, type PillTone } from './status-pill'

/** Thẻ đơn gọn dùng chung cho đơn món và đơn thẻ quà */
export function OrderCard({
  code,
  statusTone,
  statusLabel,
  time,
  total,
  extra,
  itemsSummary,
  actions,
  onClick,
}: {
  code: string
  statusTone: PillTone
  statusLabel: string
  time: string
  total: string
  extra?: ReactNode
  itemsSummary: ReactNode
  actions?: ReactNode
  /** bấm vào thẻ (vd. mở chi tiết); bấm trong vùng `actions` không tính */
  onClick?: () => void
}) {
  return (
    <article
      onClick={onClick}
      className={`grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1.5 px-4 py-3.5 divider-inset ${onClick ? 'cursor-pointer hover:bg-muted/60' : ''}`}
    >
      <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1">
        <span className="font-semibold tabular-nums">{code}</span>
        <StatusPill tone={statusTone}>{statusLabel}</StatusPill>
        <span className="text-[13px] tabular-nums text-muted-foreground">{time}</span>
      </div>
      <div className="row-span-2 text-right">
        <div className="whitespace-nowrap text-base font-bold tabular-nums">{total}</div>
        {extra && <div className="text-xs text-muted-foreground">{extra}</div>}
      </div>
      <div className="min-w-0 text-[13px] text-muted-foreground">{itemsSummary}</div>
      {actions && (
        // bấm nút / hộp thoại (portal vẫn lan sự kiện theo cây React) không được mở luôn thẻ
        <div className="col-span-2 mt-1 flex flex-wrap items-center gap-2" onClick={(e) => e.stopPropagation()}>
          {actions}
        </div>
      )}
    </article>
  )
}
