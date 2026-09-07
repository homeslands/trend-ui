import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'

import { useOrderFlowStore, OrderFlowStep, IOrderingData } from '@/stores'
import { OrderTypeEnum, IOrderItem } from '@/types'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}))

vi.mock('@/hooks', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/hooks')>()),
  useOrderBySlug: () => ({ data: undefined, refetch: vi.fn(), isLoading: false }),
}))

vi.mock('@/utils', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/utils')>()),
  useCalculateDeliveryFee: () => ({ deliveryFee: 15000 }),
}))

const { default: CustomerDisplayPage } = await import('../page')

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

describe('CustomerDisplayPage - phí giao hàng ở bước đặt món', () => {
  beforeEach(() => {
    useOrderFlowStore.getState().clearAllData()
  })

  it('hiện dòng phí ship và cộng vào tổng, khớp số thu ngân đang thu', () => {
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

    render(<CustomerDisplayPage />)

    expect(screen.getByText('order.deliveryFee')).toBeInTheDocument()
    expect(screen.getByText(/65[.,]000/)).toBeInTheDocument()
  })
})
