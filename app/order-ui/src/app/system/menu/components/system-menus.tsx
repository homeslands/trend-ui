import { useEffect } from 'react'
import moment from 'moment'
import { useTranslation } from 'react-i18next'

import { IGroupedMenuItem, IMenuItem, IOrderItem } from '@/types'
import { showToast } from '@/utils'
import { useIsMobile } from '@/hooks'
import { SystemAddToCartDrawer } from '@/components/app/drawer'
import { OrderFlowStep, useOrderFlowStore, useUserStore } from '@/stores'
import { SystemMenuGrid } from './system-menu-grid'


interface IMenuProps {
  groupedItems: IGroupedMenuItem[]
  isLoading?: boolean
}

export default function SystemMenus({ groupedItems, isLoading }: IMenuProps) {
  const { t: tToast } = useTranslation('toast')
  const isMobile = useIsMobile()
  const {
    currentStep,
    isHydrated,
    orderingData,
    initializeOrdering,
    addOrderingItem,
    setCurrentStep
  } = useOrderFlowStore()
  const { userInfo } = useUserStore()

  // 🚀 Đảm bảo đang ở ORDERING phase khi component mount
  useEffect(() => {
    if (isHydrated) {
      // Chuyển về ORDERING phase nếu đang ở phase khác
      if (currentStep !== OrderFlowStep.ORDERING) {
        setCurrentStep(OrderFlowStep.ORDERING)
      }

      // Khởi tạo ordering data nếu chưa có
      if (!orderingData) {
        initializeOrdering()
        return
      }

      // Chỉ re-initialize nếu user đã đăng nhập nhưng orderingData không có owner
      if (userInfo?.slug && !orderingData.owner?.trim()) {
        initializeOrdering()
      }
    }
  }, [isHydrated, currentStep, orderingData, userInfo?.slug, setCurrentStep, initializeOrdering])

  const handleAddToCart = (product: IMenuItem) => {
    if (!isHydrated) return
    if (!product?.product?.isCustomPrice && (!product?.product?.variants || product?.product?.variants.length === 0)) return

    // Step 2: Ensure ORDERING phase
    if (currentStep !== OrderFlowStep.ORDERING) {
      setCurrentStep(OrderFlowStep.ORDERING)
    }

    // Khởi tạo ordering data nếu chưa có
    if (!orderingData) {
      initializeOrdering()
      return
    }

    // Chỉ re-initialize nếu user đã đăng nhập nhưng orderingData không có owner
    if (userInfo?.slug && !orderingData.owner?.trim()) {
      initializeOrdering()
    }

    
    // Step 3: Create order item with proper structure
    const firstVariant = product?.product?.variants?.[0]
    const orderItem: IOrderItem = {
      id: `item_${moment().valueOf()}_${Math.random().toString(36).substr(2, 9)}`,
      slug: product?.product?.slug,
      image: product?.product?.image,
      name: product?.product?.name,
      quantity: 1,
      size: firstVariant?.size?.name ?? '',
      allVariants: product?.product?.variants,
      variant: firstVariant,
      originalPrice: product?.product?.isCustomPrice ? 0 : firstVariant?.price,
      description: product?.product?.description,
      isLimit: product?.product?.isLimit,
      isGift: product?.product?.isGift,
      isCustomPrice: product?.product?.isCustomPrice || false,
      promotion: product?.product?.isCustomPrice ? null : (product?.promotion ?? null),
      promotionValue: product?.product?.isCustomPrice ? 0 : (product?.promotion?.value ?? 0),
      note: '',
    }

    const added = addOrderingItem(orderItem)
    if (added) showToast(tToast('toast.addSuccess'))
  };

  return (
    <SystemMenuGrid
      groupedItems={groupedItems}
      isLoading={isLoading}
      onAdd={handleAddToCart}
      canAdd={isHydrated}
      // Điện thoại: mở drawer chọn size / ghi chú thay cho nút thêm nhanh
      renderAddAction={isMobile ? (item) => <SystemAddToCartDrawer product={item} /> : undefined}
    />
  )
}
