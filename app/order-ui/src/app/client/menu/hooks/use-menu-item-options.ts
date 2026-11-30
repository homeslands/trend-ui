import { useState } from 'react'

import { IMenuItem } from '@/types'
import { applyPromotionPercent, getPromotionPercent } from '@/utils'
import { getRemainingStock, useMenuCart } from './use-menu-cart'

/**
 * Trạng thái chọn size / ghi chú nhanh / ghi chú / số lượng cho một món, dùng chung cho
 * bảng chọn ở trang menu và trang chi tiết món. Thêm vào giỏ qua useMenuCart (gộp dòng trùng).
 */
export function useMenuItemOptions(item: IMenuItem) {
  const { addItem, quantityOf } = useMenuCart()
  const product = item.product
  const variants = product.variants ?? []
  const promotionPercent = getPromotionPercent(item)

  const [variantSlug, setVariantSlug] = useState(variants[0]?.slug ?? '')
  const [quickNotes, setQuickNotes] = useState<string[]>([])
  const [note, setNote] = useState('')
  const [quantity, setQuantity] = useState(1)

  const selectedVariant = variants.find((v) => v.slug === variantSlug) ?? variants[0]
  const remaining = getRemainingStock(item, quantityOf(product.slug))
  const unitPrice = selectedVariant ? applyPromotionPercent(selectedVariant.price, promotionPercent) : 0
  const canAdd = !!selectedVariant && remaining > 0

  const toggleQuickNote = (label: string) => {
    setQuickNotes((prev) => (prev.includes(label) ? prev.filter((x) => x !== label) : [...prev, label]))
  }

  const decrease = () => setQuantity((q) => Math.max(1, q - 1))
  const increase = () => setQuantity((q) => Math.min(q + 1, Math.max(1, remaining)))

  /** Thêm vào giỏ với lựa chọn hiện tại; trả về true nếu đã thêm. */
  const addToCart = () => {
    if (!selectedVariant || remaining <= 0) return false
    const fullNote = [...quickNotes, note.trim()].filter(Boolean).join(', ')
    return addItem(item, selectedVariant, Math.min(quantity, remaining), fullNote)
  }

  return {
    variants,
    promotionPercent,
    selectedVariant,
    selectVariant: setVariantSlug,
    quickNotes,
    toggleQuickNote,
    note,
    setNote,
    quantity,
    decrease,
    increase,
    remaining,
    unitPrice,
    total: unitPrice * quantity,
    canAdd,
    addToCart,
  }
}

export type IMenuItemOptionsState = ReturnType<typeof useMenuItemOptions>
