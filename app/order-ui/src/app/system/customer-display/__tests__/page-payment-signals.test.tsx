import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'

import {
  useCustomerDisplaySignalStore,
  useOrderFlowStore,
  OrderFlowStep,
  IPaymentData,
} from '@/stores'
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

const order = {
  slug: 'order-x',
  subtotal: 50000,
  orderItems: [],
  createdAt: new Date().toISOString(),
  owner: { firstName: 'Nguyen', lastName: 'Van A', phonenumber: '0900000001' },
  payment: { amount: 50000, qrCode: 'qr-order-x' },
} as unknown as IOrder

/** Đơn đã có payment nhưng CHƯA có mã QR — trạng thái ngay sau khi bấm xác nhận. */
const orderWithoutQr = {
  ...order,
  payment: { amount: 50000 },
} as unknown as IOrder

function seedPayment(
  paymentMethod: PaymentMethod,
  qrCode: string,
  orderData: IOrder = order,
) {
  useOrderFlowStore.setState({
    currentStep: OrderFlowStep.PAYMENT,
    paymentData: {
      orderSlug: 'order-x',
      paymentMethod,
      qrCode,
      paymentSlug: 'payment-order-x',
      isQrValid: true,
      orderData,
    } as IPaymentData,
    isHydrated: true,
  })
}

describe('CustomerDisplayPage - tín hiệu từ màn thu ngân', () => {
  beforeEach(() => {
    useOrderFlowStore.getState().clearAllData()
    useCustomerDisplaySignalStore.getState().hide()
  })

  it('hiện lời cảm ơn khi thu ngân báo đã thanh toán, kể cả lúc phiên đã bị dọn', () => {
    // Đúng thứ tự thật: màn thu ngân báo rồi dọn `paymentData` ngay sau đó.
    useCustomerDisplaySignalStore.getState().signalPaid()

    render(<CustomerDisplayPage />)

    expect(screen.getByText('order.orderSuccess')).toBeInTheDocument()
  })

  it('mốc cảm ơn đã qua thì không hiện nữa', () => {
    useCustomerDisplaySignalStore.setState({ paidUntil: Date.now() - 1000 })

    render(<CustomerDisplayPage />)

    expect(screen.queryByText('order.orderSuccess')).not.toBeInTheDocument()
  })

  it('tiền mặt thì không bày thẻ "quét để thanh toán"', () => {
    seedPayment(PaymentMethod.CASH, 'qr-order-x')

    render(<CustomerDisplayPage />)

    expect(screen.queryByText('paymentMethod.scanToPay')).not.toBeInTheDocument()
  })

  it('chuyển khoản mà chưa có mã thì báo đang tạo, không để thẻ trống', () => {
    seedPayment(PaymentMethod.BANK_TRANSFER, '', orderWithoutQr)

    render(<CustomerDisplayPage />)

    expect(screen.getByText('paymentMethod.scanToPay')).toBeInTheDocument()
    expect(screen.getByText('order.creatingQrCode')).toBeInTheDocument()
    expect(screen.queryByAltText('QR Code')).not.toBeInTheDocument()
  })
})
