import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { NumericFormat } from 'react-number-format'

import { Button, Input } from '@/components/ui'
import { CASH_MAX_DIGITS } from '@/constants'
import { cn } from '@/lib/utils'
import { calculateCashTender, formatCurrency, suggestCashAmounts } from '@/utils'

interface StaffCashTenderedPanelProps {
  amountDue: number
  value: number | null
  onChange: (value: number | null) => void
  /** Gọi khi thu ngân nhấn Enter trong ô nhập và số tiền không thiếu. */
  onSubmit?: () => void
}

const INPUT_ID = 'cash-received-input'

export default function StaffCashTenderedPanel({
  amountDue,
  value,
  onChange,
  onSubmit,
}: StaffCashTenderedPanelProps) {
  const { t } = useTranslation('menu')
  const inputRef = useRef<HTMLInputElement>(null)
  const hasInput = amountDue > 0

  // Thu ngân vừa chọn tiền mặt là sắp gõ số khách đưa. Lúc đổi đơn, `amountDue` có thể
  // về 0 trong chốc lát (đơn chưa tải xong) rồi mới có số thật — focus phải chạy lại khi
  // ô nhập vừa xuất hiện, không chỉ lúc mount (TRE-479).
  useEffect(() => {
    if (hasInput) inputRef.current?.focus()
  }, [hasInput])

  if (amountDue <= 0) {
    return (
      <div className="p-3 text-sm rounded-md bg-muted text-muted-foreground">
        {t('paymentMethod.cashFreeOrder')}
      </div>
    )
  }

  const { status, change, shortage } = calculateCashTender(amountDue, value)
  const isShort = status === 'short'
  const hasChange = status === 'change' || status === 'large'

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2 justify-between items-baseline">
        <label htmlFor={INPUT_ID} className="text-sm font-semibold">
          {t('paymentMethod.cashReceived')}
        </label>
        <span className="text-sm text-muted-foreground">
          {t('paymentMethod.cashAmountDue')}{' '}
          <span className="font-bold tabular-nums text-primary">{formatCurrency(amountDue)}</span>
        </span>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {suggestCashAmounts(amountDue).map((amount) => {
          const isSelected = value === amount
          return (
            <Button
              key={amount}
              type="button"
              variant="outline"
              aria-pressed={isSelected}
              className={cn(
                'h-11 tabular-nums',
                isSelected && 'border-primary bg-primary/10 text-primary hover:bg-primary/10 hover:text-primary',
              )}
              onClick={() => onChange(amount)}
            >
              {formatCurrency(amount)}
            </Button>
          )
        })}
      </div>

      <div className="relative">
        <NumericFormat
          id={INPUT_ID}
          getInputRef={inputRef}
          customInput={Input}
          value={value ?? ''}
          thousandSeparator
          allowNegative={false}
          decimalScale={0}
          inputMode="numeric"
          autoComplete="off"
          placeholder={t('paymentMethod.cashReceivedPlaceholder')}
          aria-invalid={isShort}
          className={cn(
            'pr-20 h-12 text-lg tabular-nums',
            isShort && 'border-destructive focus-visible:ring-destructive',
          )}
          isAllowed={({ value: raw }) => raw.length <= CASH_MAX_DIGITS}
          // Chỉ báo lên khi người dùng gõ; đổi `value` từ nút gợi ý không được bắn ngược lại.
          onValueChange={({ floatValue }, { source }) => {
            if (source === 'event') onChange(floatValue ?? null)
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !isShort) onSubmit?.()
          }}
        />
        {value != null && (
          <button
            type="button"
            className="absolute right-9 top-1/2 px-1 text-xs -translate-y-1/2 text-muted-foreground hover:text-foreground"
            onClick={() => {
              onChange(null)
              inputRef.current?.focus()
            }}
          >
            {t('paymentMethod.cashClear')}
          </button>
        )}
        <span
          aria-hidden="true"
          className="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none text-muted-foreground"
        >
          đ
        </span>
      </div>

      {isShort && (
        <p role="alert" className="px-3 py-2 text-xs rounded-md bg-destructive/10 text-destructive">
          {t('paymentMethod.cashShortageHint')}
        </p>
      )}
      {status === 'large' && (
        <p className="px-3 py-2 text-xs text-orange-800 bg-orange-50 rounded-md border border-orange-200">
          {t('paymentMethod.cashLargeChangeWarning', { amount: formatCurrency(change) })}
        </p>
      )}

      <div className="flex justify-between items-baseline pt-3 border-t border-dashed">
        <span className={cn('text-base font-medium text-muted-foreground', isShort && 'text-destructive')}>
          {isShort ? t('paymentMethod.cashShortage') : t('paymentMethod.cashChange')}
        </span>
        <span
          data-testid="cash-tender-result"
          className={cn(
            'text-2xl font-extrabold tabular-nums',
            status === 'empty' && 'text-muted-foreground',
            hasChange && 'text-primary',
            isShort && 'text-destructive',
          )}
        >
          {formatCurrency(isShort ? shortage : change)}
        </span>
      </div>
    </div>
  )
}
