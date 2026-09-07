import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'

import { useOrderFlowStore, OrderFlowStep, IPaymentData } from '@/stores'
import { PaymentMethod } from '@/constants'
import { IOrder } from '@/types'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}))

vi.mock('@/hooks', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/hooks')>()),
  useOrderBySlug: () => ({ data: undefined, refetch: vi.fn(), isLoading: false }),
}))

// `useDisplayView` gọi `useCalculateDeliveryFee` (bên trong là một `useQuery`) để tính phí
// ship ở bước đặt món, nên render trần không còn đủ nữa: không có QueryClientProvider thì
// React Query ném ngay. Mock ở đây cho đúng phạm vi của các test này — chúng kiểm màn thanh
// toán, nơi phí ship lấy từ đơn trên server chứ không phải từ quãng đường.
vi.mock('@/utils', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/utils')>()),
  useCalculateDeliveryFee: () => ({ deliveryFee: 0 }),
}))

const { default: CustomerDisplayPage } = await import('../page')

/**
 * Món giá tuỳ chỉnh: `variant.price` chỉ là giá THAM KHẢO lúc tạo món (99.000),
 * còn giá tính tiền là giá nhân viên nhập tay (50.000). `subtotal` của đơn theo giá nhập.
 */
const customPriceOrder = {
  slug: 'order-x',
  subtotal: 50000,
  createdAt: new Date().toISOString(),
  payment: { amount: 50000, qrCode: 'qr-order-x' },
  orderItems: [
    {
      slug: 'item-1',
      quantity: 1,
      subtotal: 50000,
      isCustomPrice: true,
      customPrice: 50000,
      variant: { price: 99000, product: { slug: 'p-1', name: 'Cà phê đặc biệt' } },
    },
  ],
} as unknown as IOrder

describe('CustomerDisplayPage - món giá tuỳ chỉnh', () => {
  beforeEach(() => {
    useOrderFlowStore.getState().clearAllData()
    useOrderFlowStore.setState({
      currentStep: OrderFlowStep.PAYMENT,
      paymentData: {
        orderSlug: 'order-x',
        paymentMethod: PaymentMethod.BANK_TRANSFER,
        qrCode: 'qr-order-x',
        paymentSlug: 'payment-order-x',
        isQrValid: true,
        orderData: customPriceOrder,
      } as IPaymentData,
      isHydrated: true,
    })
  })

  it('hiện giá nhân viên đã nhập, không phải giá tham khảo trong catalog', () => {
    render(<CustomerDisplayPage />)

    expect(screen.getAllByText('50,000 đ').length).toBeGreaterThan(0)
    expect(screen.queryByText('99,000 đ')).not.toBeInTheDocument()
  })

  it('tổng tiền khớp đúng số tiền của mã QR', () => {
    render(<CustomerDisplayPage />)

    // `subtotal` là con số API dùng dựng mã QR; khách nhìn thấy phải đúng con số đó.
    const shown = screen.getAllByText('50,000 đ')
    expect(shown.length).toBeGreaterThan(0)
  })

  it('ẩn khối giảm giá vì loại đơn này không áp khuyến mãi hay voucher', () => {
    render(<CustomerDisplayPage />)

    expect(screen.queryByText('order.total')).not.toBeInTheDocument()
    expect(screen.queryByText('order.discount')).not.toBeInTheDocument()
    expect(screen.getByText('order.totalPayment')).toBeInTheDocument()
  })
})
