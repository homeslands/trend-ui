import { useState } from 'react'
import { AlertTriangle } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { ProductImage } from '@/assets/images'
import { QuantitySelector } from '@/components/app/button'
import { ItemNoteChip, ItemNoteEditor, ItemNoteTrigger } from '@/components/app/input'
import { ProductVariantSelect } from '@/components/app/select'
import { publicFileURL, VOUCHER_TYPE } from '@/constants'
import { cn } from '@/lib'
import { useOrderFlowStore } from '@/stores'
import { IDisplayCartItem, IOrderItem } from '@/types'
import { formatCurrency } from '@/utils'

interface CartItemRowProps {
  item: IOrderItem
  display?: IDisplayCartItem
  isSoldOut: boolean
  onRemove: (item: IOrderItem) => void
}

/**
 * Một dòng món trong khung "Món đã chọn".
 * - Chỉ một nút xoá: nút "−" của bộ số lượng đổi thành thùng rác khi còn 1 phần.
 * - Giá hiện một lần: thành tiền bên phải; số lượng > 1 thì thêm giá mỗi phần nhỏ bên dưới.
 * - Ghi chú gập: chưa có thì là nút "Ghi chú", có rồi thì là chip bấm để sửa.
 */
export default function CartItemRow({ item, display, isSoldOut, onRemove }: CartItemRowProps) {
  const { t } = useTranslation('menu')
  const [isEditingNote, setIsEditingNote] = useState(false)
  const voucher = useOrderFlowStore((state) => state.orderingData?.voucher)
  const changeOrderingItemVariant = useOrderFlowStore((state) => state.changeOrderingItemVariant)

  const original = item.originalPrice || 0
  const unitPrice = display?.finalPrice ?? original
  const hasDiscount = unitPrice < original
  const isSamePriceVoucher =
    voucher?.type === VOUCHER_TYPE.SAME_PRICE_PRODUCT && (display?.voucherDiscount ?? 0) > 0
  // `promotionDiscount` trong IDisplayCartItem là số tiền giảm cho MỘT ĐƠN VỊ (xem
  // calculateCartItemDisplay trong src/utils/cart.ts: được tính từ `original` — cũng là
  // giá một đơn vị — và chỉ nhân với `quantity` sau này ở calculateCartTotals). Vì vậy
  // chia trực tiếp cho `original` (giá gốc một đơn vị) là đúng đơn vị, không cần chia
  // thêm cho quantity.
  const promotionPercent =
    original > 0 ? Math.round(((display?.promotionDiscount ?? 0) / original) * 100) : 0
  // Món chỉ có một size thì không cần ô đổi size
  const canChangeVariant = !item.isCustomPrice && (item.allVariants?.length ?? 0) > 1

  return (
    <article
      id={`cart-row-${item.id}`}
      className={cn(
        'grid grid-cols-[64px_minmax(0,1fr)] items-start gap-3 px-4 py-3 border-t sm:grid-cols-[80px_minmax(0,1fr)] sm:gap-4',
        isSoldOut && 'bg-amber-50 dark:bg-amber-950/20',
      )}
    >
      <img
        src={item.image ? `${publicFileURL}/${item.image}` : ProductImage}
        alt={item.name}
        width={80}
        height={80}
        loading="lazy"
        onError={(e) => {
          // Gỡ handler TRƯỚC khi gán fallback: nếu chính ProductImage cũng lỗi tải
          // (404, offline...), không có onerror = null thì onError sẽ tự gọi lại
          // chính nó vô hạn lần vì src vừa đổi vẫn kích hoạt lỗi mới.
          e.currentTarget.onerror = null
          e.currentTarget.src = ProductImage
        }}
        className="object-cover w-16 h-16 rounded-xl sm:w-20 sm:h-20"
      />

      <div className="flex flex-col gap-2 min-w-0">
        <div className="flex gap-3 items-start">
          <div className="flex-1 min-w-0">
            <h3 className="text-[0.95rem] font-semibold leading-snug">{item.name}</h3>
            {(canChangeVariant || isSamePriceVoucher || promotionPercent > 0) && (
              <div className="flex flex-wrap gap-1.5 items-center mt-1">
                {canChangeVariant && (
                  <ProductVariantSelect
                    variants={item.allVariants}
                    value={item.variant?.slug}
                    fallbackLabel={item.size}
                    onChange={(slug) => changeOrderingItemVariant(item.id, slug)}
                  />
                )}
                {isSamePriceVoucher ? (
                  <span className="px-2 py-0.5 text-[11px] font-semibold text-white bg-green-600 rounded-md">
                    {t('menu.samePriceBadge', { value: formatCurrency(unitPrice) })}
                  </span>
                ) : (
                  promotionPercent > 0 && (
                    <span className="px-2 py-0.5 text-[11px] font-semibold text-white rounded-md bg-primary">
                      {t('menu.promotionBadge', { value: promotionPercent })}
                    </span>
                  )
                )}
              </div>
            )}
          </div>

          <div className="leading-tight text-right shrink-0 tabular-nums">
            <p className="text-[0.95rem] font-bold">{formatCurrency(unitPrice * item.quantity)}</p>
            {hasDiscount && (
              <p className="text-xs line-through text-muted-foreground">
                {formatCurrency(original * item.quantity)}
              </p>
            )}
            {item.quantity > 1 && (
              <p className="text-xs text-muted-foreground">
                {t('menu.perUnitPrice', { price: formatCurrency(unitPrice) })}
              </p>
            )}
          </div>
        </div>

        {isSoldOut && (
          <div className="flex gap-2 items-center px-2 py-1.5 text-xs text-amber-700 bg-amber-100 rounded-md dark:bg-amber-900/30">
            <AlertTriangle size={14} />
            <span>{t('menu.soldOutInCart')}</span>
            <button
              type="button"
              onClick={() => onRemove(item)}
              className="ml-auto underline whitespace-nowrap"
            >
              {t('menu.removeSoldOut')}
            </button>
          </div>
        )}

        <div className="flex flex-wrap gap-2 items-center">
          {item.isCustomPrice ? (
            <span className="text-xs text-muted-foreground">x1</span>
          ) : (
            <QuantitySelector cartItem={item} onRequestRemove={() => onRemove(item)} />
          )}
          {!isEditingNote &&
            (item.note?.trim() ? (
              <ItemNoteChip note={item.note} onClick={() => setIsEditingNote(true)} />
            ) : (
              <ItemNoteTrigger showLabel onClick={() => setIsEditingNote(true)} />
            ))}
        </div>

        {isEditingNote && <ItemNoteEditor item={item} onDone={() => setIsEditingNote(false)} />}
      </div>
    </article>
  )
}
