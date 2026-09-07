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
  useOrderBySlug: () => ({
    data: undefined,
    refetch: vi.fn(),
    isLoading: false,
  }),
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
 * Bản ghi localStorage hỏng còn sót: `orderSlug` là đơn đang thanh toán, nhưng
 * `orderData` lại là đơn trước cùng toàn bộ thông tin cá nhân của khách trước.
 */
const staleOrderOfPreviousCustomer = {
  slug: 'order-y',
  subtotal: 50000,
  orderItems: [],
  owner: {
    firstName: 'Khach',
    lastName: 'Cu',
    phonenumber: '0900000001',
  },
  payment: { amount: 50000, qrCode: 'qr-cua-don-y' },
} as unknown as IOrder

describe('CustomerDisplayPage - dữ liệu đơn cũ trong paymentData', () => {
  beforeEach(() => {
    useOrderFlowStore.getState().clearAllData()
  })

  it('không hiển thị đơn khác với đơn đang thanh toán', () => {
    useOrderFlowStore.setState({
      currentStep: OrderFlowStep.PAYMENT,
      paymentData: {
        orderSlug: 'order-x',
        paymentMethod: PaymentMethod.BANK_TRANSFER,
        qrCode: 'qr-cua-don-y',
        paymentSlug: 'payment-cua-don-y',
        isQrValid: true,
        orderData: staleOrderOfPreviousCustomer,
      } as IPaymentData,
      isHydrated: true,
    })

    render(<CustomerDisplayPage />)

    expect(screen.queryByText('0900000001')).not.toBeInTheDocument()
    // Cả dạng đã che cũng không được xuất hiện: dòng thông tin khách phải biến mất hẳn,
    // chứ không phải chỉ bị che bởi lớp mask của bước thanh toán.
    expect(screen.queryByText('0900***001')).not.toBeInTheDocument()
    expect(screen.queryByText(/Khach/)).not.toBeInTheDocument()
  })

  it('vẫn hiển thị thông tin khách khi orderData đúng đơn đang thanh toán', () => {
    useOrderFlowStore.setState({
      currentStep: OrderFlowStep.PAYMENT,
      paymentData: {
        orderSlug: 'order-y',
        paymentMethod: PaymentMethod.BANK_TRANSFER,
        qrCode: 'qr-cua-don-y',
        paymentSlug: 'payment-cua-don-y',
        isQrValid: true,
        orderData: staleOrderOfPreviousCustomer,
      } as IPaymentData,
      isHydrated: true,
    })

    render(<CustomerDisplayPage />)

    // Ở bước thanh toán số điện thoại bị che, nên positive control là dạng đã che —
    // vẫn chứng minh dữ liệu của ĐÚNG đơn được hiển thị.
    expect(screen.getByText('0900***001')).toBeInTheDocument()
  })
})
