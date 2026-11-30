import { useState, type KeyboardEvent } from 'react'
import { ChevronRight, PencilLine } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Input } from '@/components/ui'
import { useOrderFlowStore } from '@/stores'
import { cn } from '@/lib/utils'

interface ICartOrderNoteRowProps {
  // Ghi chú đơn hiện tại (orderingData.description)
  note: string
  /** Lưu ghi chú đơn; mặc định ghi vào giỏ tạo đơn (màn sửa đơn truyền hàm ghi vào bản nháp) */
  onSave?: (note: string) => void
}

/**
 * Ghi chú cho cả đơn, thu gọn thành một dòng thay cho ô nhập 3 dòng luôn mở.
 * Bấm để mở ô nhập (có sẵn con trỏ); Enter hoặc bấm ra ngoài là lưu.
 */
export function CartOrderNoteRow({ note, onSave }: ICartOrderNoteRowProps) {
  const { t } = useTranslation('menu')
  const addOrderingNote = useOrderFlowStore((state) => state.addOrderNote)
  const addOrderNote = onSave ?? addOrderingNote
  const [isEditing, setIsEditing] = useState(false)
  const [value, setValue] = useState(note)

  const open = () => {
    setValue(note)
    setIsEditing(true)
  }

  const save = () => {
    addOrderNote(value.trim())
    setIsEditing(false)
  }

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      save()
    } else if (e.key === 'Escape') {
      // Huỷ: đóng ô, không lưu chữ đang gõ (ghi chú cũ vẫn nằm nguyên trong store)
      e.preventDefault()
      setIsEditing(false)
    }
  }

  if (isEditing) {
    return (
      <div className="p-2">
        <Input
          autoFocus
          value={value}
          placeholder={t('menu.orderNotePlaceholder')}
          aria-label={t('menu.orderNoteRow')}
          className="h-9 text-sm border-primary focus-visible:ring-primary/40"
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={handleKeyDown}
          onBlur={save}
        />
      </div>
    )
  }

  return (
    <button
      type="button"
      onClick={open}
      aria-label={note ? `${t('menu.orderNoteRow')}: ${note}` : t('menu.orderNoteRow')}
      className="flex gap-2 items-center px-3 w-full h-10 text-sm text-left hover:bg-muted/50"
    >
      <PencilLine className="w-4 h-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      <span
        className={cn(
          'flex-1 min-w-0 truncate',
          note ? 'font-medium text-orange-800 dark:text-orange-200' : 'text-muted-foreground',
        )}
      >
        {note || t('menu.orderNoteRow')}
      </span>
      <ChevronRight className="w-4 h-4 shrink-0 text-muted-foreground" aria-hidden="true" />
    </button>
  )
}
