import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Minus, Plus } from 'lucide-react'

import { Button, Input, Label } from '@/components/ui'
import { cn } from '@/lib/utils'
import { applyPromotionPercent, formatCurrency } from '@/utils'
import { IMenuItemOptionsState } from '../hooks/use-menu-item-options'

const QUICK_NOTE_KEYS = ['lessSugar', 'lessIce', 'noIce', 'hot'] as const

interface IMenuItemOptionFieldsProps {
  options: IMenuItemOptionsState
  /** id gốc cho ô ghi chú (một trang có thể có nhiều bộ chọn) */
  idPrefix: string
  /** Ẩn phần chọn size khi món chỉ có một size */
  hideSingleSize?: boolean
  size?: 'default' | 'lg'
  /** Nút đặt cùng hàng với bộ số lượng (vd. "Thêm vào giỏ · tổng" trong bảng chọn) */
  quantityAction?: ReactNode
}

/** Chọn size (kèm giá từng size), ghi chú nhanh + ô ghi chú, và số lượng. */
export function MenuItemOptionFields({
  options,
  idPrefix,
  hideSingleSize = false,
  size = 'default',
  quantityAction,
}: IMenuItemOptionFieldsProps) {
  const { t } = useTranslation('menu')
  const { variants, selectedVariant, promotionPercent } = options
  const showSizes = variants.length > 1 || (!hideSingleSize && variants.length > 0)
  const large = size === 'lg'
  const noteId = `${idPrefix}-note`

  return (
    <div className={cn('flex flex-col', large ? 'gap-6' : 'gap-5')}>
      {showSizes && (
        <fieldset className="flex flex-col gap-2">
          <legend className={cn('mb-2 font-semibold', large ? 'text-base' : 'text-sm')}>{t('menu.chooseSize')}</legend>
          <div className={cn('grid grid-cols-3 gap-2', large && 'max-w-md sm:gap-2.5')}>
            {variants.map((v) => {
              const selected = v.slug === selectedVariant?.slug
              return (
                <button
                  key={v.slug}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => options.selectVariant(v.slug)}
                  className={cn(
                    'flex flex-col gap-0.5 justify-center items-center rounded-xl border transition-colors bg-background',
                    large ? 'h-[3.75rem]' : 'h-14',
                    selected ? 'border-2 border-primary bg-primary/10' : 'border-border hover:border-primary/60',
                  )}
                >
                  <span className="text-[0.95rem] font-bold uppercase">{v.size?.name}</span>
                  <span className="text-xs text-muted-foreground">
                    {formatCurrency(applyPromotionPercent(v.price, promotionPercent))}
                  </span>
                </button>
              )
            })}
          </div>
        </fieldset>
      )}

      <div className={cn('flex flex-col gap-2', large && 'max-w-lg')}>
        <Label htmlFor={noteId} className={cn('font-semibold', large ? 'text-base' : 'text-sm')}>
          {t('menu.note')} <span className="text-sm font-normal text-muted-foreground">{t('menu.noteOptional')}</span>
        </Label>
        <div className="flex flex-wrap gap-1.5">
          {QUICK_NOTE_KEYS.map((key) => {
            const label = t(`menu.quickNotes.${key}`)
            const on = options.quickNotes.includes(label)
            return (
              <button
                key={key}
                type="button"
                aria-pressed={on}
                onClick={() => options.toggleQuickNote(label)}
                className={cn(
                  'px-3 h-9 text-sm rounded-full border transition-colors first-letter:uppercase bg-background',
                  on ? 'border-primary bg-primary/10 text-primary font-medium' : 'border-border text-foreground',
                )}
              >
                {label}
              </button>
            )
          })}
        </div>
        <Input
          id={noteId}
          value={options.note}
          onChange={(e) => options.setNote(e.target.value)}
          placeholder={t('menu.itemNoteExample')}
          className="h-11 bg-background"
        />
      </div>

      <div className="flex gap-3 items-center">
        {large && <span className="text-base font-semibold">{t('menu.quantity')}</span>}
        <div className="flex gap-1.5 items-center">
          <Button
            type="button"
            variant="outline"
            size="icon"
            aria-label={t('menu.decreaseQuantity')}
            disabled={options.quantity <= 1}
            onClick={options.decrease}
            className="w-11 h-11 rounded-full"
          >
            <Minus className="w-4 h-4" />
          </Button>
          <span className="w-6 font-bold text-center" aria-live="polite">{options.quantity}</span>
          <Button
            type="button"
            variant="outline"
            size="icon"
            aria-label={t('menu.increaseQuantity')}
            disabled={options.quantity >= options.remaining}
            onClick={options.increase}
            className="w-11 h-11 rounded-full"
          >
            <Plus className="w-4 h-4" />
          </Button>
        </div>
        {quantityAction}
      </div>
    </div>
  )
}
