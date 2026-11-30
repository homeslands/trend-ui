import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within } from '@testing-library/react'

import {
  useCustomerDisplaySignalStore,
  useOrderFlowStore,
  OrderFlowStep,
  IPaymentData,
} from '@/stores'
import { PaymentMethod } from '@/constants'
import { IOrder } from '@/types'
import { formatCurrency } from '@/utils'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}))

vi.mock('@/hooks', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/hooks')>()),
  useOrderBySlug: () => ({ data: undefined, refetch: vi.fn(), isLoading: false }),
}))

// Cùng lý do với page-payment-signals.test.tsx: useDisplayView gọi useCalculateDeliveryFee (useQuery).
vi.mock('@/utils', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/utils')>()),
  useCalculateDeliveryFee: () => ({ deliveryFee: 0 }),
}))

const { default: CustomerDisplayPage } = await import('../page')

const order = {
  slug: 'order-x',
  subtotal: 35000,
  orderItems: [],
  createdAt: new Date().toISOString(),
  owner: { firstName: 'Nguyen', lastName: 'Van A', phonenumber: '0900000001' },
  payment: { amount: 35000 },
} as unknown as IOrder

function seedPayment(paymentMethod: PaymentMethod, cashReceived: number | null, orderData: IOrder = order) {
  useOrderFlowStore.setState({
    currentStep: OrderFlowStep.PAYMENT,
    paymentData: {
      orderSlug: 'order-x',
      paymentMethod,
      qrCode: '',
      paymentSlug: 'payment-order-x',
      isQrValid: false,
      orderData,
      cashReceived,
    } as IPaymentData,
    isHydrated: true,
  })
}

describe('CustomerDisplayPage - tiền khách đưa (TRE-479)', () => {
  beforeEach(() => {
    useOrderFlowStore.getState().clearAllData()
    useCustomerDisplaySignalStore.getState().hide()
  })

  it('hiện khách đưa và tiền thừa khi thu ngân đã nhập', () => {
    seedPayment(PaymentMethod.CASH, 50000)

    render(<CustomerDisplayPage />)

    // Thẻ riêng, tách khỏi thẻ tổng tiền để "Tiền thừa" không tranh chỗ với "Tổng tiền".
    const card = screen.getByTestId('cash-tendered-card')
    expect(within(card).getByText('paymentMethod.cash')).toBeInTheDocument()
    expect(within(card).getByText('paymentMethod.cashReceivedOnDisplay')).toBeInTheDocument()
    expect(within(card).getByText(formatCurrency(50000))).toBeInTheDocument()
    expect(within(card).getByText('paymentMethod.cashChange')).toBeInTheDocument()
    expect(within(card).getByText(formatCurrency(15000))).toBeInTheDocument()
  })

  it('đưa thiếu thì hiện còn thiếu', () => {
    seedPayment(PaymentMethod.CASH, 20000)

    render(<CustomerDisplayPage />)

    expect(screen.getByText('paymentMethod.cashShortage')).toBeInTheDocument()
    expect(screen.getByText(formatCurrency(15000))).toBeInTheDocument()
    expect(screen.queryByText('paymentMethod.cashChange')).not.toBeInTheDocument()
  })

  it('chưa nhập thì không hiện gì thêm', () => {
    seedPayment(PaymentMethod.CASH, null)

    render(<CustomerDisplayPage />)

    expect(screen.queryByTestId('cash-tendered-card')).not.toBeInTheDocument()
    expect(screen.queryByText('paymentMethod.cashReceivedOnDisplay')).not.toBeInTheDocument()
  })
})

describe('CustomerDisplayPage - thẻ tổng tiền', () => {
  beforeEach(() => {
    useOrderFlowStore.getState().clearAllData()
    useCustomerDisplaySignalStore.getState().hide()
  })

  it('ẩn "Tổng tiền hàng" khi bằng đúng tổng tiền, tránh hai số trùng nhau', () => {
    seedPayment(PaymentMethod.CASH, 50000, { ...order, originalSubtotal: 35000 } as IOrder)

    render(<CustomerDisplayPage />)

    expect(screen.queryByText('order.total')).not.toBeInTheDocument()
    expect(screen.getByText('order.totalPayment')).toBeInTheDocument()
  })

  it('vẫn hiện "Tổng tiền hàng" khi khác tổng tiền', () => {
    seedPayment(PaymentMethod.CASH, 50000, { ...order, originalSubtotal: 45000 } as IOrder)

    render(<CustomerDisplayPage />)

    expect(screen.getByText('order.total')).toBeInTheDocument()
    expect(screen.getByText(formatCurrency(45000))).toBeInTheDocument()
  })
})
