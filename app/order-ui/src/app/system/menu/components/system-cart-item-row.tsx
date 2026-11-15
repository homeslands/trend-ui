import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react'
import { PencilLine, Trash2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button, Input } from '@/components/ui'
import { QuantitySelector } from '@/components/app/button'
import { useOrderFlowStore } from '@/stores'
import { IOrderItem } from '@/types'
import { capitalizeFirstLetter, formatCurrency } from '@/utils'
import { cn } from '@/lib/utils'

const NOTE_MAX_LENGTH = 120

// Ghi chú nhanh hay dùng; bấm để thêm vào ghi chú, bấm lại để bỏ
const QUICK_NOTE_KEYS = [
  'menu.quickNotes.lessSugar',
  'menu.quickNotes.lessIce',
  'menu.quickNotes.noIce',
  'menu.quickNotes.hot',
]

const splitNote = (note: string) =>
  note.split(',').map((part) => part.trim()).filter(Boolean)

interface IItemNoteEditorProps {
  item: IOrderItem
  onDone: () => void
}

/**
 * Ô nhập ghi chú món: mở là có sẵn con trỏ, Enter hoặc bấm ra ngoài là lưu.
 * Xoá hết chữ rồi lưu thì món trở về nút "Ghi chú".
 */
export function ItemNoteEditor({ item, onDone }: IItemNoteEditorProps) {
  const { t } = useTranslation('menu')
  const addNote = useOrderFlowStore((state) => state.addNote)
  const [value, setValue] = useState(item.note || '')
  // Ghi chú lúc mở ô — để Esc trả về đúng bản này (nhãn nhanh đã ghi thẳng vào store)
  const [originalNote] = useState(item.note || '')

  const save = (next: string) => {
    addNote(item.id, next.trim())
    onDone()
  }

  const cancel = () => {
    addNote(item.id, originalNote)
    onDone()
  }

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      save(value)
    } else if (e.key === 'Escape') {
      e.preventDefault()
      cancel()
    }
  }

  // Bấm nhãn ghi chú nhanh không được làm ô nhập mất focus (onBlur sẽ đóng ô trước khi nhận click)
  const keepFocus = (e: MouseEvent) => e.preventDefault()

  const toggleQuickNote = (label: string) => {
    const parts = splitNote(value)
    const next = (parts.includes(label) ? parts.filter((p) => p !== label) : [...parts, label]).join(', ')
    setValue(next)
    addNote(item.id, next)
  }

  const currentParts = splitNote(value)

  return (
    <div className="flex flex-col gap-1.5">
      <Input
        autoFocus
        value={value}
        maxLength={NOTE_MAX_LENGTH}
        placeholder={t('menu.itemNotePlaceholder')}
        aria-label={t('menu.note')}
        className="h-9 text-sm border-primary focus-visible:ring-primary/40"
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={handleKeyDown}
        onBlur={() => save(value)}
      />
      <div className="flex flex-wrap gap-1.5">
        {QUICK_NOTE_KEYS.map((key) => {
          const label = t(key)
          const active = currentParts.includes(label)
          return (
            <button
              key={key}
              type="button"
              aria-pressed={active}
              onMouseDown={keepFocus}
              onClick={() => toggleQuickNote(label)}
              className={cn(
                'h-7 px-2.5 rounded-full border text-[13px] transition-colors',
                active
                  ? 'border-primary bg-primary text-white'
                  : 'border-input bg-background text-foreground hover:bg-muted',
              )}
            >
              {label}
            </button>
          )
        })}
      </div>
    </div>
  )
}

interface IItemNoteChipProps {
  note: string
  onClick: () => void
}

// Ghi chú đã lưu: nhãn cam bấm vào để sửa (cùng kiểu với sheet chi tiết đơn)
export function ItemNoteChip({ note, onClick }: IItemNoteChipProps) {
  const { t } = useTranslation('menu')
  return (
    <button
      type="button"
      onClick={onClick}
      title={t('menu.editItemNote')}
      className="inline-flex gap-1 items-start self-start px-2 py-1 max-w-full text-[13px] font-medium text-left text-orange-800 bg-orange-50 rounded-md dark:bg-orange-950 dark:text-orange-200"
    >
      <PencilLine className="mt-0.5 w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span className="break-words min-w-0">{note}</span>
    </button>
  )
}

interface IItemNoteTriggerProps {
  onClick: () => void
}

// Nút thêm ghi chú: màn rộng (xl, giỏ ~320px) có chữ "Ghi chú" cho dễ nhận ra; màn hẹp hơn
// chỉ còn icon để hàng thao tác không bị chật. Tooltip không chạy trên cảm ứng nên không dựa vào nó.
export function ItemNoteTrigger({ onClick }: IItemNoteTriggerProps) {
  const { t } = useTranslation('menu')
  return (
    <Button
      type="button"
      variant="ghost"
      onClick={onClick}
      aria-label={t('menu.addItemNote')}
      title={t('menu.addItemNote')}
      className="gap-1 px-2 h-9 text-[13px] font-normal shrink-0 text-muted-foreground"
    >
      <PencilLine className="w-4 h-4" aria-hidden="true" />
      <span className="hidden xl:inline" aria-hidden="true">{t('menu.addItemNote')}</span>
    </Button>
  )
}

interface ISystemCartItemRowProps {
  item: IOrderItem
  // Đơn giá sau khuyến mãi/voucher (cart-content đã tính sẵn qua calculateCartItemDisplay)
  unitPrice: number
  onRemove: () => void
  // Món vừa thêm từ menu: nháy nền và cuộn tới để biết món nằm đâu trong giỏ
  highlight?: boolean
}

/**
 * Khung thẻ nhẹ cho một món: nền trắng, viền xám mảnh, bo góc (các thẻ cách nhau 6px ở
 * cart-content). Đang sửa ghi chú → nền xám nhạt để biết ô nhập thuộc món nào; vừa thêm →
 * nháy nền cam nhạt và cuộn tới.
 */
export function CartItemCard({
  highlight = false,
  editing = false,
  children,
}: {
  highlight?: boolean
  editing?: boolean
  children: ReactNode
}) {
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (highlight) ref.current?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' })
  }, [highlight])

  return (
    <div
      ref={ref}
      data-cart-item
      data-recently-added={highlight ? 'true' : undefined}
      className={cn(
        'flex flex-col gap-1.5 px-3 py-2.5 rounded-lg border transition-colors duration-700',
        highlight
          ? 'bg-primary/10 border-primary/40'
          : editing
            ? 'bg-muted/40'
            : 'bg-background',
      )}
    >
      {children}
    </div>
  )
}

/**
 * Một món trong giỏ màn tạo đơn, gọn 2 hàng:
 *   tên ............................ thành tiền
 *                                  (đơn giá / món — chỉ khi số lượng > 1)
 *   size              [− n +]  ✎  🗑
 * Đơn giá nằm dưới thành tiền chứ không chen vào hàng nút: giỏ chỉ rộng ~25% màn hình,
 * hàng nút đã chiếm gần hết chỗ. Ghi chú chỉ thêm hàng khi có (nhãn cam) hoặc đang sửa.
 */
export function SystemCartItemRow({ item, unitPrice, onRemove, highlight = false }: ISystemCartItemRowProps) {
  const { t } = useTranslation('menu')
  const [isEditingNote, setIsEditingNote] = useState(false)
  const size = capitalizeFirstLetter(item.size || '')

  return (
    <CartItemCard highlight={highlight} editing={isEditingNote}>
      <div className="flex gap-3 items-start">
        <span className="flex-1 min-w-0 text-sm font-semibold leading-snug break-words xl:text-[15px]">
          {item.name}
        </span>
        <div className="flex flex-col items-end tabular-nums shrink-0">
          <span className="text-sm font-semibold whitespace-nowrap xl:text-[15px]">
            {formatCurrency(unitPrice * item.quantity)}
          </span>
          {/* Số lượng 1 thì đơn giá = thành tiền, không lặp lại */}
          {item.quantity > 1 && (
            <span className="text-xs whitespace-nowrap text-muted-foreground">
              {`${formatCurrency(unitPrice)} ${t('order.perUnit')}`}
            </span>
          )}
        </div>
      </div>

      <div className="flex gap-1 items-center">
        <span className="flex-1 min-w-0 text-xs truncate text-muted-foreground" title={size}>{size}</span>
        <QuantitySelector cartItem={item} />
        {!item.note && !isEditingNote && <ItemNoteTrigger onClick={() => setIsEditingNote(true)} />}
        <Button
          variant="ghost"
          size="icon"
          onClick={onRemove}
          aria-label={t('menu.removeItem')}
          className="shrink-0 text-destructive hover:bg-destructive/10 hover:text-destructive"
        >
          <Trash2 className="w-4 h-4" />
        </Button>
      </div>

      {isEditingNote ? (
        <ItemNoteEditor item={item} onDone={() => setIsEditingNote(false)} />
      ) : (
        item.note && <ItemNoteChip note={item.note} onClick={() => setIsEditingNote(true)} />
      )}
    </CartItemCard>
  )
}
