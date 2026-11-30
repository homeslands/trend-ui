import { useTranslation } from 'react-i18next'
import { X } from 'lucide-react'

export interface ICloneSelectionItem {
  key: string
  label: string
  onRemove: () => void
}

interface ICloneMenuSelectionPanelProps {
  createItems: ICloneSelectionItem[]
  overwriteItems: ICloneSelectionItem[]
  emptyText: string
  maxNote?: string
  /** Đang gửi / đang tạo: khoá nút ✕ */
  disabled?: boolean
}

function SelectionGroup({
  title,
  items,
  disabled,
}: {
  title: string
  items: ICloneSelectionItem[]
  disabled?: boolean
}) {
  const { t } = useTranslation(['menu'])
  if (items.length === 0) return null
  return (
    <div className="flex flex-col gap-2">
      <span className="text-xs font-medium uppercase text-muted-foreground">
        {title} ({items.length})
      </span>
      <ul className="flex flex-wrap gap-1.5">
        {items.map((item) => (
          <li
            key={item.key}
            className="inline-flex items-center gap-1 rounded-md border bg-background py-1 pl-2 pr-1 text-xs"
          >
            {item.label}
            <button
              type="button"
              aria-label={t('menu.cloneRemoveDate', { date: item.label })}
              onClick={item.onRemove}
              disabled={disabled}
              className="rounded-sm p-0.5 text-muted-foreground hover:bg-accent hover:text-foreground disabled:pointer-events-none disabled:opacity-50"
            >
              <X className="h-3 w-3" />
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}

// Cột "Đã chọn": người dùng luôn thấy mình sắp tạo mới / ghi đè những gì
export function CloneMenuSelectionPanel({
  createItems,
  overwriteItems,
  emptyText,
  maxNote,
  disabled = false,
}: ICloneMenuSelectionPanelProps) {
  const { t } = useTranslation(['menu'])
  const count = createItems.length + overwriteItems.length

  return (
    <div className="flex flex-col gap-3 rounded-md border bg-muted/30 p-3">
      <span className="text-sm font-semibold">
        {t('menu.cloneSelectedTitle', { count })}
      </span>
      {count === 0 ? (
        <p className="text-sm text-muted-foreground">{emptyText}</p>
      ) : (
        <>
          <SelectionGroup
            title={t('menu.cloneGroupCreate')}
            items={createItems}
            disabled={disabled}
          />
          <SelectionGroup
            title={t('menu.cloneGroupOverwrite')}
            items={overwriteItems}
            disabled={disabled}
          />
        </>
      )}
      {maxNote && <p className="text-xs text-muted-foreground">{maxNote}</p>}
    </div>
  )
}
