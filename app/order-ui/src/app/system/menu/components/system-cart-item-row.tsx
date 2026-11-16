import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Trash2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui'
import { QuantitySelector } from '@/components/app/button'
import { ItemNoteChip, ItemNoteEditor, ItemNoteTrigger } from '@/components/app/input'
import { IOrderItem } from '@/types'
import { capitalizeFirstLetter, formatCurrency } from '@/utils'
import { cn } from '@/lib/utils'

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
