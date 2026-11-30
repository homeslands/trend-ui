import { Fragment } from 'react'
import { useTranslation } from 'react-i18next'
import { Check } from 'lucide-react'

import { cn } from '@/lib/utils'

interface IWizardStepperProps {
  steps: string[]
  current: number
  // Không truyền → thanh bước chỉ để xem (đang gửi / đã tạo xong)
  onJump?: (index: number) => void
  // Không truyền → dùng `product.wizardStepJump`
  jumpLabel?: (name: string) => string
}

// Thanh bước ngang: [số] Tên ──── [số] Tên ──── …
// Màn hình hẹp chỉ hiện tên bước đang làm, vòng và khe nhỏ hơn để 5 bước vừa 360px.
// Từ sm hiện đủ tên; khe 8px để vừa 640px (tiếng Anh). Đường nối flex-1 lấp phần dư.
export default function WizardStepper({
  steps,
  current,
  onJump,
  jumpLabel,
}: IWizardStepperProps) {
  const { t } = useTranslation(['product'])

  return (
    <ol className="flex w-full items-center gap-1 sm:gap-2">
      {steps.map((label, i) => {
        const done = i < current
        const active = i === current
        const content = (
          <>
            <span
              className={cn(
                'inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-xs font-medium tabular-nums transition-colors sm:h-7 sm:w-7',
                done && 'border-primary bg-primary text-primary-foreground',
                active && 'border-foreground bg-muted text-foreground',
                !done && !active && 'border-border text-muted-foreground',
              )}
            >
              {done ? <Check className="h-3.5 w-3.5" strokeWidth={3} /> : i + 1}
            </span>
            <span
              className={cn(
                'whitespace-nowrap text-sm',
                active
                  ? 'font-semibold text-foreground'
                  : 'hidden text-muted-foreground sm:inline',
                done && 'text-foreground group-hover:underline',
              )}
            >
              {label}
            </span>
          </>
        )

        return (
          <Fragment key={i}>
            {i > 0 && (
              <li
                aria-hidden
                className={cn(
                  'h-px min-w-2 flex-1 transition-colors',
                  i <= current ? 'bg-primary' : 'bg-border',
                )}
              />
            )}
            <li
              className="flex shrink-0 items-center"
              aria-current={active ? 'step' : undefined}
            >
              {done && onJump ? (
                <button
                  type="button"
                  className="group flex items-center gap-2 rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                  aria-label={
                    jumpLabel
                      ? jumpLabel(label)
                      : t('product.wizardStepJump', { name: label })
                  }
                  onClick={() => onJump(i)}
                >
                  {content}
                </button>
              ) : (
                <div className="flex items-center gap-2">{content}</div>
              )}
            </li>
          </Fragment>
        )
      })}
    </ol>
  )
}
