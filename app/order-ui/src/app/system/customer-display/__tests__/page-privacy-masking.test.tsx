import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'

import {
  useCustomerDisplaySignalStore,
  useOrderFlowStore,
  OrderFlowStep,
  IPaymentData,
  IOrderingData,
} from '@/stores'
import { PaymentMethod } from '@/constants'
import { IOrder, OrderTypeEnum } from '@/types'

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

const { default: CustomerDisplayPage } = await import('../page')

const PHONE = '0900000001'
const ADDRESS = '123 Nguyễn Huệ, Phường Bến Nghé, Quận 1, TP.HCM'

const deliveryOrder = {
  slug: 'order-x',
  subtotal: 50000,
  orderItems: [],
  type: OrderTypeEnum.DELIVERY,
  owner: { firstName: 'Nguyen', lastName: 'Van A', phonenumber: PHONE },
  deliveryPhone: PHONE,
  deliveryTo: { formattedAddress: ADDRESS },
  payment: { amount: 50000, qrCode: 'qr-order-x' },
} as unknown as IOrder

/**
 * Bước đặt món: khách đang soát lại đơn nên phải thấy đầy đủ để xác nhận đúng địa chỉ
 * giao và đúng số điện thoại — sai một số nhà là hỏng đơn giao.
 */
const orderingDelivery = {
  id: 'draft-1',
  slug: 'draft-1',
  orderItems: [],
  owner: '',
  ownerFullName: 'Nguyen Van A',
  ownerPhoneNumber: PHONE,
  type: OrderTypeEnum.DELIVERY,
  voucher: null,
  approvalBy: '',
  deliveryAddress: ADDRESS,
  deliveryPhone: PHONE,
} as unknown as IOrderingData

describe('CustomerDisplayPage - che thông tin cá nhân ở bước thanh toán', () => {
  beforeEach(() => {
    useOrderFlowStore.getState().clearAllData()
    useCustomerDisplaySignalStore.getState().hide()
  })

  function seedDeliveryPayment() {
    useOrderFlowStore.setState({
      currentStep: OrderFlowStep.PAYMENT,
      paymentData: {
        orderSlug: 'order-x',
        paymentMethod: PaymentMethod.BANK_TRANSFER,
        qrCode: 'qr-order-x',
        paymentSlug: 'payment-order-x',
        isQrValid: true,
        orderData: deliveryOrder,
      } as IPaymentData,
      isHydrated: true,
    })
  }

  it('thu ngân bấm soát thì hiện lại đầy đủ SĐT và địa chỉ', () => {
    seedDeliveryPayment()
    useCustomerDisplaySignalStore.getState().reveal()

    render(<CustomerDisplayPage />)

    expect(screen.getAllByText(PHONE).length).toBeGreaterThan(0)
    expect(screen.getByText(ADDRESS)).toBeInTheDocument()
    expect(screen.queryByText('0900***001')).not.toBeInTheDocument()
  })

  it('mốc soát đã qua thì che lại, không cần ai dọn', () => {
    seedDeliveryPayment()
    // Thu ngân bấm 30 giây trước rồi đóng cửa sổ: mốc nằm trong quá khứ.
    useCustomerDisplaySignalStore.setState({ revealUntil: Date.now() - 30_000 })

    render(<CustomerDisplayPage />)

    expect(screen.queryByText(PHONE)).not.toBeInTheDocument()
    expect(screen.queryByText(ADDRESS)).not.toBeInTheDocument()
  })

  it('che số điện thoại và rút gọn địa chỉ khi đang thanh toán', () => {
    useOrderFlowStore.setState({
      currentStep: OrderFlowStep.PAYMENT,
      paymentData: {
        orderSlug: 'order-x',
        paymentMethod: PaymentMethod.BANK_TRANSFER,
        qrCode: 'qr-order-x',
        paymentSlug: 'payment-order-x',
        isQrValid: true,
        orderData: deliveryOrder,
      } as IPaymentData,
      isHydrated: true,
    })

    render(<CustomerDisplayPage />)

    expect(screen.queryByText(PHONE)).not.toBeInTheDocument()
    expect(screen.queryByText(ADDRESS)).not.toBeInTheDocument()
    expect(screen.getAllByText('0900***001').length).toBeGreaterThan(0)
    expect(
      screen.getByText('… Phường Bến Nghé, Quận 1, TP.HCM'),
    ).toBeInTheDocument()
  })

  it('vẫn hiện tên khách khi đang thanh toán để khách biết đúng đơn của mình', () => {
    useOrderFlowStore.setState({
      currentStep: OrderFlowStep.PAYMENT,
      paymentData: {
        orderSlug: 'order-x',
        paymentMethod: PaymentMethod.BANK_TRANSFER,
        qrCode: 'qr-order-x',
        paymentSlug: 'payment-order-x',
        isQrValid: true,
        orderData: deliveryOrder,
      } as IPaymentData,
      isHydrated: true,
    })

    render(<CustomerDisplayPage />)

    expect(screen.getByText('Nguyen Van A')).toBeInTheDocument()
  })

  it('hiện đầy đủ số điện thoại và địa chỉ ở bước đặt món để khách soát', () => {
    useOrderFlowStore.setState({
      currentStep: OrderFlowStep.ORDERING,
      orderingData: {
        ...orderingDelivery,
        orderItems: [
          {
            id: 'item-1',
            slug: 'item-1',
            quantity: 1,
            originalPrice: 50000,
            price: 50000,
            promotionValue: 0,
            variant: 'variant-1',
            productSlug: 'product-1',
          },
        ],
      } as unknown as IOrderingData,
      isHydrated: true,
    })

    render(<CustomerDisplayPage />)

    expect(screen.getAllByText(PHONE).length).toBeGreaterThan(0)
    expect(screen.getByText(ADDRESS)).toBeInTheDocument()
  })
})
