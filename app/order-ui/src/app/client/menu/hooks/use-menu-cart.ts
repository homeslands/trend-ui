import { useCallback, useEffect, useMemo } from 'react'
import moment from 'moment'
import { useTranslation } from 'react-i18next'

import { OrderFlowStep, useOrderFlowStore, useUserStore } from '@/stores'
import { IMenuItem, IOrderItem, IProductVariant } from '@/types'
import { showToast } from '@/utils'

/**
 * Đảm bảo giỏ đang ở bước ORDERING khi vào trang menu.
 * Trước đây mỗi thẻ món tự chạy effect này — giờ chạy một lần ở trang.
 */
export function useEnsureOrderingPhase() {
  const { userInfo } = useUserStore()
  const isHydrated = useOrderFlowStore((state) => state.isHydrated)
  const currentStep = useOrderFlowStore((state) => state.currentStep)
  const orderingData = useOrderFlowStore((state) => state.orderingData)
  const setCurrentStep = useOrderFlowStore((state) => state.setCurrentStep)
  const initializeOrdering = useOrderFlowStore((state) => state.initializeOrdering)

  useEffect(() => {
    if (!isHydrated) return
    if (currentStep !== OrderFlowStep.ORDERING) {
      setCurrentStep(OrderFlowStep.ORDERING)
    }
    if (!orderingData) {
      initializeOrdering()
      return
    }
    // Giỏ tạo lúc chưa đăng nhập (chưa có chủ) → khởi tạo lại theo tài khoản
    if (userInfo?.slug && !orderingData.owner?.trim()) {
      initializeOrdering()
    }
  }, [isHydrated, currentStep, orderingData, userInfo?.slug, setCurrentStep, initializeOrdering])
}

export function useMenuCart() {
  const { t: tToast } = useTranslation('toast')
  const orderItems = useOrderFlowStore((state) => state.orderingData?.orderItems)

  const items = useMemo(() => orderItems ?? [], [orderItems])

  /** Tổng số ly / phần của một sản phẩm trong giỏ (mọi size, mọi ghi chú). */
  const quantityOf = useCallback(
    (productSlug: string) =>
      items
        .filter((line) => line.slug === productSlug)
        .reduce((sum, line) => sum + line.quantity, 0),
    [items],
  )

  /** Dòng giỏ "trơn" của một size — không ghi chú — để tăng giảm ngay trên thẻ món. */
  const findPlainLine = useCallback(
    (productSlug: string, variantSlug: string) =>
      items.find(
        (line) =>
          line.slug === productSlug &&
          line.variant?.slug === variantSlug &&
          !line.note?.trim(),
      ),
    [items],
  )

  const addItem = useCallback(
    (menuItem: IMenuItem, variant: IProductVariant, quantity = 1, note = '') => {
      const store = useOrderFlowStore.getState()
      if (!store.isHydrated) return false

      if (store.currentStep !== OrderFlowStep.ORDERING) {
        store.setCurrentStep(OrderFlowStep.ORDERING)
      }
      const orderingData = useOrderFlowStore.getState().orderingData
      const userSlug = useUserStore.getState().userInfo?.slug
      if (!orderingData || (userSlug && !orderingData.owner?.trim())) {
        store.initializeOrdering()
      }

      const product = menuItem.product
      const trimmedNote = note.trim()

      // Cùng món, cùng size, cùng ghi chú đã có trong giỏ → cộng số lượng vào dòng đó thay vì
      // thêm dòng mới (trước đây bấm thêm 5 lần ra 5 dòng giống hệt nhau trong giỏ).
      const sameLine = useOrderFlowStore
        .getState()
        .orderingData?.orderItems.find(
          (line) =>
            !line.isCustomPrice &&
            line.slug === product.slug &&
            line.variant?.slug === variant.slug &&
            (line.note ?? '').trim() === trimmedNote,
        )
      if (sameLine) {
        useOrderFlowStore.getState().updateOrderingItemQuantity(sameLine.id, sameLine.quantity + quantity)
        showToast(tToast('toast.addSuccess'))
        return true
      }

      const orderItem: IOrderItem = {
        id: `item_${moment().valueOf()}_${Math.random().toString(36).slice(2, 11)}`,
        slug: product.slug,
        image: product.image,
        name: product.name,
        quantity,
        size: variant.size?.name,
        allVariants: product.variants,
        variant,
        originalPrice: variant.price,
        productSlug: product.slug,
        description: product.description,
        isLimit: product.isLimit,
        isGift: product.isGift,
        promotion: menuItem.promotion ? menuItem.promotion : null,
        promotionValue: menuItem.promotion ? menuItem.promotion.value : 0,
        note: trimmedNote,
      }

      const added = useOrderFlowStore.getState().addOrderingItem(orderItem)
      if (added) showToast(tToast('toast.addSuccess'))
      return added
    },
    [tToast],
  )

  /** Đặt số lượng một dòng giỏ; về 0 thì xoá dòng. */
  const setLineQuantity = useCallback((lineId: string, quantity: number) => {
    const store = useOrderFlowStore.getState()
    if (quantity <= 0) {
      store.removeOrderingItem(lineId)
      return
    }
    store.updateOrderingItemQuantity(lineId, quantity)
  }, [])

  return { items, quantityOf, findPlainLine, addItem, setLineQuantity }
}

/** Còn được thêm bao nhiêu phần (món giới hạn số lượng); không giới hạn → Infinity. */
export function getRemainingStock(menuItem: IMenuItem, quantityInCart: number): number {
  if (!menuItem.product?.isLimit) return Number.POSITIVE_INFINITY
  return Math.max(0, (menuItem.currentStock ?? 0) - quantityInCart)
}
