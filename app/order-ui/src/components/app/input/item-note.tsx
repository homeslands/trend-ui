import { useState, type KeyboardEvent, type MouseEvent } from 'react'
import { PencilLine } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button, Input } from '@/components/ui'
import { useOrderFlowStore } from '@/stores'
import { IOrderItem } from '@/types'
import { cn } from '@/lib/utils'

// Ghi chú món dùng chung cho giỏ nhân viên (app/system/menu) và giỏ khách (app/client/cart)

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
  /** Lưu ghi chú; mặc định ghi vào giỏ tạo đơn (màn sửa đơn truyền hàm ghi vào bản nháp) */
  onSaveNote?: (itemId: string, note: string) => void
}

/**
 * Ô nhập ghi chú món: mở là có sẵn con trỏ, Enter hoặc bấm ra ngoài là lưu.
 * Xoá hết chữ rồi lưu thì món trở về nút "Ghi chú".
 */
export function ItemNoteEditor({ item, onDone, onSaveNote }: IItemNoteEditorProps) {
  const { t } = useTranslation('menu')
  const addOrderingNote = useOrderFlowStore((state) => state.addNote)
  const addNote = onSaveNote ?? addOrderingNote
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
  /** Luôn hiện chữ "Ghi chú" (giỏ khách). Mặc định chỉ hiện từ xl — giỏ nhân viên hẹp ~320px */
  showLabel?: boolean
}

// Nút thêm ghi chú: màn rộng (xl, giỏ ~320px) có chữ "Ghi chú" cho dễ nhận ra; màn hẹp hơn
// chỉ còn icon để hàng thao tác không bị chật. Tooltip không chạy trên cảm ứng nên không dựa vào nó.
export function ItemNoteTrigger({ onClick, showLabel = false }: IItemNoteTriggerProps) {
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
      <span className={showLabel ? undefined : 'hidden xl:inline'} aria-hidden="true">{t('menu.addItemNote')}</span>
    </Button>
  )
}
