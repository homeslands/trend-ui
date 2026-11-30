import { KeyboardEvent, ReactNode, useRef } from 'react'

import { cn } from '@/lib/utils'

export interface IChoiceCardOption<T extends string> {
  value: T
  icon: ReactNode
  title: string
  description: string
  /** Dòng phụ dưới mô tả (vd. ví dụ), ngăn bằng gạch đứt */
  hint?: ReactNode
  disabled?: boolean
  disabledReason?: string
}

export interface IChoiceCardGroupProps<T extends string> {
  value: T
  onChange: (value: T) => void
  options: IChoiceCardOption<T>[]
  ariaLabel: string
  /** Số cột từ `sm` trở lên; mobile luôn 1 cột. Mặc định 2. */
  columns?: 1 | 2
  /** Khoá cả nhóm (vd. đang gửi); không hiện `disabledReason` của từng thẻ */
  disabled?: boolean
}

const NEXT_KEYS = ['ArrowRight', 'ArrowDown']
const PREV_KEYS = ['ArrowLeft', 'ArrowUp']

/**
 * Nhóm thẻ chọn một (radio) dạng thẻ lớn: icon + tiêu đề + mô tả + chấm tròn.
 * Phím mũi tên chuyển sang thẻ bật kế tiếp (quay vòng, bỏ qua thẻ khoá);
 * chỉ thẻ đang chọn nhận Tab (roving tabindex).
 */
export function ChoiceCardGroup<T extends string>({
  value,
  onChange,
  options,
  ariaLabel,
  columns = 2,
  disabled: groupDisabled = false,
}: IChoiceCardGroupProps<T>) {
  const refs = useRef<Partial<Record<string, HTMLButtonElement | null>>>({})
  const enabled = groupDisabled ? [] : options.filter((o) => !o.disabled)
  // Giá trị hiện tại bị khoá / không có trong danh sách → thẻ bật đầu tiên nhận Tab
  const tabbable = enabled.some((o) => o.value === value)
    ? value
    : enabled[0]?.value

  // Thẻ đang chọn: chỉ chuyển focus, không gọi onChange (tránh reset state ở cha)
  const select = (next: T) => {
    if (next !== value) onChange(next)
    refs.current[next]?.focus()
  }

  const handleKeyDown = (e: KeyboardEvent<HTMLButtonElement>, current: T) => {
    let step = 0
    if (NEXT_KEYS.includes(e.key)) step = 1
    else if (PREV_KEYS.includes(e.key)) step = -1
    else if (e.key === 'Home' || e.key === 'End') {
      e.preventDefault()
      const target = e.key === 'Home' ? enabled[0] : enabled[enabled.length - 1]
      if (target) select(target.value)
      return
    }
    if (step === 0 || enabled.length === 0) return
    e.preventDefault()
    const index = enabled.findIndex((o) => o.value === current)
    const nextIndex =
      index === -1
        ? 0
        : (index + step + enabled.length) % enabled.length
    select(enabled[nextIndex].value)
  }

  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      aria-disabled={groupDisabled || undefined}
      className={cn(
        'grid grid-cols-1 gap-2.5',
        columns === 2 && 'sm:grid-cols-2',
      )}
    >
      {options.map((option) => {
        const checked = option.value === value
        const disabled = groupDisabled || !!option.disabled
        return (
          <button
            key={option.value}
            ref={(el) => {
              refs.current[option.value] = el
            }}
            type="button"
            role="radio"
            aria-checked={checked}
            aria-disabled={disabled || undefined}
            disabled={disabled}
            tabIndex={option.value === tabbable ? 0 : -1}
            onClick={() => !disabled && !checked && onChange(option.value)}
            onKeyDown={(e) => handleKeyDown(e, option.value)}
            className={cn(
              'relative flex w-full items-start gap-3 rounded-lg border-[1.5px] bg-background p-3.5 pr-10 text-left transition-colors',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background',
              checked
                ? 'border-primary bg-primary/10'
                : 'border-border hover:border-primary/50',
              disabled && 'cursor-not-allowed bg-muted/40 hover:border-border',
            )}
          >
            <span
              aria-hidden="true"
              className={cn(
                'mt-px flex h-[22px] w-[22px] shrink-0 items-center justify-center [&_svg]:h-[22px] [&_svg]:w-[22px]',
                checked ? 'text-primary' : 'text-muted-foreground',
                disabled && 'opacity-50',
              )}
            >
              {option.icon}
            </span>
            <span className="flex min-w-0 flex-col gap-0.5">
              <span
                className={cn(
                  'text-[15px] font-semibold leading-snug',
                  disabled && 'opacity-50',
                )}
              >
                {option.title}
              </span>
              <span
                className={cn(
                  'text-[13px] leading-snug text-muted-foreground',
                  disabled && 'opacity-50',
                )}
              >
                {option.description}
              </span>
              {option.hint && (
                <span
                  className={cn(
                    'mt-1 border-t border-dashed pt-1.5 text-xs leading-snug text-muted-foreground',
                    disabled && 'opacity-50',
                  )}
                >
                  {option.hint}
                </span>
              )}
              {option.disabled && option.disabledReason && (
                <span className="mt-1 text-xs font-medium text-foreground/80">
                  {option.disabledReason}
                </span>
              )}
            </span>
            <span
              aria-hidden="true"
              className={cn(
                'absolute right-3 top-3 h-[18px] w-[18px] rounded-full border-[1.5px] transition-colors',
                checked
                  ? 'border-primary bg-primary shadow-[inset_0_0_0_3px_hsl(var(--background))]'
                  : 'border-border bg-background',
                disabled && 'opacity-50',
              )}
            />
          </button>
        )
      })}
    </div>
  )
}
