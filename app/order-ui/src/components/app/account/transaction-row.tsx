import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { Coffee, Gift, Minus, Plus } from 'lucide-react'

import { cn } from '@/lib/utils'
import { POSITIVE_TEXT } from './status-pill'

export type TransactionIcon = 'in' | 'out' | 'gift' | 'order'

const ICON: Record<TransactionIcon, { el: ReactNode; cls: string }> = {
  in: { el: <Plus className="h-4 w-4" />, cls: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300' },
  out: { el: <Minus className="h-4 w-4" />, cls: 'bg-muted text-muted-foreground' },
  gift: { el: <Gift className="h-4 w-4" />, cls: 'bg-primary/10 text-primary' },
  order: { el: <Coffee className="h-4 w-4" />, cls: 'bg-muted text-muted-foreground' },
}

interface TransactionRowProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'title'> {
  icon: TransactionIcon
  title: ReactNode
  subtitle: ReactNode
  /** số đã định dạng, không dấu (vd. "12 điểm") */
  amount: string
  positive: boolean
  /** dòng nhỏ dưới số (vd. "Còn 340 điểm") */
  meta?: ReactNode
}

/** Một dòng giao dịch (Điểm, Xu) — là button nên dùng được làm DialogTrigger asChild */
export const TransactionRow = forwardRef<HTMLButtonElement, TransactionRowProps>(
  ({ icon, title, subtitle, amount, positive, meta, className, ...props }, ref) => (
    <button
      ref={ref}
      type="button"
      className={cn(
        'divider-inset flex w-full items-center gap-3 px-4 py-3 text-left transition-colors [--divider-inset:64px] hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary',
        className,
      )}
      {...props}
    >
      <span data-icon={icon} className={cn('grid h-9 w-9 shrink-0 place-items-center rounded-lg', ICON[icon].cls)} aria-hidden="true">
        {ICON[icon].el}
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate font-medium">{title}</span>
        <span className="truncate text-[13px] text-muted-foreground">{subtitle}</span>
      </span>
      <span className="flex shrink-0 flex-col items-end">
        <span className={cn('whitespace-nowrap font-bold tabular-nums', positive && POSITIVE_TEXT)}>
          {positive ? '+' : '−'}
          {amount}
        </span>
        {meta && <span className="whitespace-nowrap text-xs text-muted-foreground">{meta}</span>}
      </span>
    </button>
  ),
)
TransactionRow.displayName = 'TransactionRow'

/** Nhóm giao dịch theo tháng */
export function TransactionGroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <div className="bg-muted px-4 py-1.5 text-xs font-semibold tracking-wide text-muted-foreground">{label}</div>
      <div className="flex flex-col">{children}</div>
    </div>
  )
}
