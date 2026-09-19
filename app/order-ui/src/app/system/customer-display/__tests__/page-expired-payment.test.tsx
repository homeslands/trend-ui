import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, render, screen } from '@testing-library/react'

import { useOrderFlowStore, OrderFlowStep, IPaymentData } from '@/stores'
import { PaymentMethod, paymentStatus } from '@/constants'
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
 * Đơn được tạo 20 phút trước — quá cửa sổ thanh toán 15 phút.
 *
 * `payment` mang đủ `paymentMethod`/`statusCode` như BE trả thật: `resolveStaffQrDisplay`
 * (dùng chung với màn thu ngân, TRE-481) đối chiếu `payment.paymentMethod` với phương thức
 * thu ngân đang chọn trước khi bày QR — thiếu nó thì `qr.code` rỗng và banner hết hạn (chỉ
 * hiện khi có `qrCode`) không bao giờ lên, che mất đúng thứ test này kiểm.
 */
function makeStaleOrder(): IOrder {
  return {
    slug: 'order-x',
    subtotal: 50000,
    orderItems: [],
    createdAt: new Date(Date.now() - 20 * 60 * 1000).toISOString(),
    owner: { firstName: 'Nguyen', lastName: 'Van A', phonenumber: '0900000001' },
    payment: {
      amount: 50000,
      qrCode: 'qr-order-x',
      paymentMethod: PaymentMethod.BANK_TRANSFER,
      statusCode: paymentStatus.PENDING,
    },
  } as unknown as IOrder
}

describe('CustomerDisplayPage - đơn hết hạn thanh toán', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    useOrderFlowStore.getState().clearAllData()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  function seedExpiredPayment() {
    useOrderFlowStore.setState({
      currentStep: OrderFlowStep.PAYMENT,
      paymentData: {
        orderSlug: 'order-x',
        paymentMethod: PaymentMethod.BANK_TRANSFER,
        qrCode: 'qr-order-x',
        paymentSlug: 'payment-order-x',
        isQrValid: true,
        orderData: makeStaleOrder(),
      } as IPaymentData,
      isHydrated: true,
    })
  }

  it('hiện thông báo hết hạn thay cho mã QR, chứ không im lặng nhảy về logo', () => {
    seedExpiredPayment()
    render(<CustomerDisplayPage />)

    // Đồng hồ đếm ngược chạy mỗi giây; tick đầu tiên phát hiện đơn đã quá hạn.
    act(() => {
      vi.advanceTimersByTime(1100)
    })

    expect(screen.getByText('order.orderExpired')).toBeInTheDocument()
    expect(screen.getByText('order.expiredAskStaff')).toBeInTheDocument()
    expect(screen.queryByAltText('QR Code')).not.toBeInTheDocument()
  })

  it('dọn phiên thanh toán sau khi đã báo cho khách', () => {
    seedExpiredPayment()
    render(<CustomerDisplayPage />)

    act(() => {
      vi.advanceTimersByTime(1100)
    })
    expect(useOrderFlowStore.getState().paymentData).not.toBeNull()

    act(() => {
      vi.advanceTimersByTime(5000)
    })

    expect(useOrderFlowStore.getState().paymentData).toBeNull()
  })
})
