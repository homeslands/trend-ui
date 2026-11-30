import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook } from '@testing-library/react'

import { useOrderFlowStore, OrderFlowStep, IOrderingData } from '@/stores'
import { OrderTypeEnum, IOrderItem } from '@/types'

vi.mock('@/hooks', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/hooks')>()),
  useOrderBySlug: () => ({ data: undefined, refetch: vi.fn(), isLoading: false }),
}))

vi.mock('@/utils', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/utils')>()),
  useCalculateDeliveryFee: () => ({ deliveryFee: 15000 }),
}))

const { useDisplayView } = await import('../use-display-view')

const draftItem = {
  id: 'item-1',
  slug: 'product-1',
  productSlug: 'product-1',
  name: 'Cà phê sữa',
  quantity: 2,
  originalPrice: 25000,
  note: '',
  promotion: null,
  promotionValue: 0,
  variant: { slug: 'variant-1', price: 25000, size: { name: 'M' } },
} as unknown as IOrderItem

describe('useDisplayView', () => {
  beforeEach(() => {
    useOrderFlowStore.getState().clearAllData()
  })

  it('ở bước đặt món giao hàng thì cộng phí ship vào tổng', () => {
    useOrderFlowStore.setState({
      currentStep: OrderFlowStep.ORDERING,
      orderingData: {
        orderItems: [draftItem],
        type: OrderTypeEnum.DELIVERY,
        voucher: null,
        deliveryDistance: 3,
      } as unknown as IOrderingData,
      isHydrated: true,
    })

    const { result } = renderHook(() => useDisplayView())

    expect(result.current.view.mode).toBe('ordering')
    expect(result.current.view.money.deliveryFee).toBe(15000)
    expect(result.current.view.money.grandTotal).toBe(65000)
  })

  it('không có dữ liệu nào thì mode là none', () => {
    const { result } = renderHook(() => useDisplayView())
    expect(result.current.view.mode).toBe('none')
  })

  it('đơn tại bàn thì không cộng phí ship, kể cả khi giỏ còn sót deliveryDistance', () => {
    useOrderFlowStore.setState({
      currentStep: OrderFlowStep.ORDERING,
      orderingData: {
        orderItems: [draftItem],
        // Giỏ cũ trong localStorage có thể mang type khác kèm quãng đường còn sót lại;
        // không gate theo type thì tổng tiền cộng nhầm một khoản phí vô hình (P0-1).
        type: OrderTypeEnum.AT_TABLE,
        voucher: null,
        deliveryDistance: 3,
      } as unknown as IOrderingData,
      isHydrated: true,
    })

    const { result } = renderHook(() => useDisplayView())

    expect(result.current.view.money.deliveryFee).toBe(0)
    expect(result.current.view.money.grandTotal).toBe(50000)
  })
})
