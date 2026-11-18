import moment from 'moment'
import { useTranslation } from 'react-i18next'

import { IGroupedMenuItem, IMenuItem, IOrderItem, IProductVariant } from '@/types'
import { showToast } from '@/utils'
import { useOrderFlowStore } from '@/stores'
import { SystemMenuGrid } from './system-menu-grid'

interface IMenuProps {
  groupedItems: IGroupedMenuItem[]
  isLoading?: boolean
}

/** Menu của màn sửa đơn (nhân viên): cùng lưới món với màn tạo đơn, thêm món vào bản nháp sửa đơn. */
export default function SystemMenusInUpdateOrder({ groupedItems, isLoading }: IMenuProps) {
  const { t: tToast } = useTranslation('toast')
  const { updatingData, addDraftItem } = useOrderFlowStore()

  const handleAddToCurrentOrder = (product: IMenuItem) => {
    if (!product?.product?.variants || product?.product?.variants.length === 0) return;
    if (!updatingData) return;

    const firstVariant = product.product.variants?.[0]
    const variant: IProductVariant | undefined = firstVariant
      ? { ...firstVariant, product: product.product }
      : undefined

    const timestamp = moment().valueOf()

    const orderItem: IOrderItem = {
      id: `item_${timestamp}_${Math.random().toString(36).substr(2, 9)}`,
      slug: product.slug,
      productSlug: product.product.slug,
      image: product.product.image,
      name: product.product.name,
      quantity: 1,
      size: firstVariant?.size?.name ?? '',
      allVariants: product.product.variants,
      variant: variant as IProductVariant,
      originalPrice: product.product.isCustomPrice ? 0 : firstVariant?.price,
      isCustomPrice: product.product.isCustomPrice || false,
      customPrice: product.product.isCustomPrice ? 0 : undefined,
      promotion: product.product.isCustomPrice ? null : (product.promotion ?? null),
      promotionValue: product.product.isCustomPrice ? 0 : (product.promotion?.value ?? 0),
      promotionDiscount: 0,
      description: product.product.description,
      isLimit: product.product.isLimit,
      isGift: false,
      note: '',
    }

    // 💡 Thêm vào store (local) - không gọi API
    const added = addDraftItem(orderItem)
    if (added) showToast(tToast('toast.addSuccess'))
    // onSuccess?.() // Callback để refresh nếu cần - đã bỏ để tránh refetch
  }

  return (
    <SystemMenuGrid
      groupedItems={groupedItems}
      isLoading={isLoading}
      onAdd={handleAddToCurrentOrder}
      canAdd={!!updatingData}
    />
  )
}
