import { FormEvent, ReactNode, useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Minus, Plus } from 'lucide-react'

import {
  Button,
  Checkbox,
  Input,
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui'
import { IMenuItem } from '@/types'
import { showToast } from '@/utils'
import { validateStockEdit } from '@/utils/menu-detail'

const QUICK_STOCKS = [10, 20, 30, 50]

export type StockEditValues = {
  defaultStock: number
  isResetCurrentStock: boolean
}

interface StockEditPopoverProps {
  item: IMenuItem
  // Request do dòng món giữ (dùng chung với công tắc khoá)
  isPending: boolean
  onSave: (values: StockEditValues, onSuccess: () => void) => void
  children: ReactNode
}

export function StockEditPopover({
  item,
  isPending,
  onSave,
  children,
}: StockEditPopoverProps) {
  const { t } = useTranslation(['menu'])
  const inputId = useId()
  const resetId = useId()
  const titleId = useId()
  const errorId = useId()
  const previewId = useId()
  const [open, setOpen] = useState(false)
  // Giữ chuỗi thô để "" / "2.5" bị báo lỗi thay vì bị âm thầm sửa
  const [value, setValue] = useState(String(item.defaultStock ?? ''))
  const [reset, setReset] = useState(false)

  const nextDefault = value.trim() === '' ? NaN : Number(value)
  const { error, min, sold, nextCurrent } = validateStockEdit(
    item,
    nextDefault,
    reset,
  )
  const current = item.currentStock ?? 0
  const total = item.defaultStock ?? 0

  const handleOpenChange = (next: boolean) => {
    if (next) {
      setValue(String(item.defaultStock ?? ''))
      setReset(false)
    }
    setOpen(next)
  }

  const step = (delta: number) => {
    const base = Number.isFinite(Number(value)) ? Math.floor(Number(value)) : 0
    setValue(String(Math.max(1, base + delta)))
  }

  // form → Enter trong ô nhập cũng lưu
  const handleSave = (e: FormEvent) => {
    e.preventDefault()
    if (error || isPending) return
    onSave({ defaultStock: nextDefault, isResetCurrentStock: reset }, () => {
      showToast(t('menu.stockEditSaved', { name: item.product.name }))
      setOpen(false)
    })
  }

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger asChild>{children}</PopoverTrigger>
      <PopoverContent
        align="start"
        aria-labelledby={titleId}
        className="w-[300px] max-w-[calc(100vw-32px)] p-3.5"
      >
        <form onSubmit={handleSave} className="flex flex-col gap-2.5">
          <h3
            id={titleId}
            className="text-[15px] font-semibold [overflow-wrap:anywhere]"
          >
            {item.product.name}
          </h3>
          <p className="text-sm tabular-nums text-muted-foreground">
            {t('menu.stockEditSummary', { current, total, sold })}
          </p>

          <label htmlFor={inputId} className="text-sm font-medium">
            {t('menu.stockEditLabel')}
          </label>
          <div className="flex items-center overflow-hidden rounded-md border">
            <Button
              type="button"
              variant="ghost"
              className="h-[38px] w-10 shrink-0 rounded-none bg-muted"
              aria-label={t('menu.stockEditDecrease')}
              onClick={() => step(-1)}
            >
              <Minus className="h-4 w-4" />
            </Button>
            <Input
              id={inputId}
              inputMode="numeric"
              value={value}
              aria-invalid={!!error}
              aria-describedby={error ? errorId : previewId}
              onChange={(e) => setValue(e.target.value)}
              className="h-[38px] min-w-0 flex-1 rounded-none border-0 text-center tabular-nums shadow-none focus-visible:ring-0"
            />
            <Button
              type="button"
              variant="ghost"
              className="h-[38px] w-10 shrink-0 rounded-none bg-muted"
              aria-label={t('menu.stockEditIncrease')}
              onClick={() => step(1)}
            >
              <Plus className="h-4 w-4" />
            </Button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {QUICK_STOCKS.map((n) => (
              <Button
                key={n}
                type="button"
                variant="outline"
                size="sm"
                className="h-auto px-2 py-0.5 text-xs"
                onClick={() => setValue(String(n))}
              >
                {n}
              </Button>
            ))}
          </div>

          <div className="flex items-start gap-2 text-sm">
            <Checkbox
              id={resetId}
              checked={reset}
              onCheckedChange={(checked) => setReset(checked === true)}
              className="mt-0.5"
            />
            <label htmlFor={resetId} className="cursor-pointer">
              {t('menu.stockEditReset')}
            </label>
          </div>

          {/* Vùng lỗi luôn có mặt, "polite": câu lỗi không đổi theo từng phím nên chỉ đọc khi lỗi xuất hiện */}
          <div
            aria-live="polite"
            className="text-xs text-destructive empty:hidden"
          >
            {error && (
              <p id={errorId}>
                {error === 'invalid'
                  ? t('menu.stockEditInvalid')
                  : t('menu.stockEditBelowSold', { min, current, sold })}
              </p>
            )}
          </div>
          {!error && (
            <p
              id={previewId}
              className="text-xs tabular-nums text-muted-foreground"
            >
              {t('menu.stockEditPreview', {
                current: Math.max(0, nextCurrent),
                total: nextDefault,
              })}
            </p>
          )}

          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setOpen(false)}
            >
              {t('menu.stockEditCancel')}
            </Button>
            <Button type="submit" size="sm" disabled={!!error || isPending}>
              {t('menu.stockEditSave')}
            </Button>
          </div>
        </form>
      </PopoverContent>
    </Popover>
  )
}
