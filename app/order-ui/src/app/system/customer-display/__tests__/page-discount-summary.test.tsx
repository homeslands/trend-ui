import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'

import { useOrderFlowStore, OrderFlowStep, IPaymentData } from '@/stores'
import { APPLICABILITY_RULE, PaymentMethod, VOUCHER_TYPE } from '@/constants'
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
 * Đơn có ĐỦ CẢ BA khoản giảm giá, mỗi khoản đi qua đúng đường tính thật của nó — chỉ đặt
 * `accumulatedPointsToUse` thôi thì một lỗi nối dây (ví dụ truyền `cartTotals.promotionDiscount`
 * thay cho tổng, hay bỏ sót một số hạng) vẫn lọt qua test.
 *
 * - `promotionDiscount` 10.000: `calculateOrderItemDisplay` tính từ `promotion.type === 'per-product'`
 *   → 10% của 100.000.
 * - `voucherDiscount` 9.000: `calculatePlacedOrderTotals` với voucher PERCENT_ORDER / ALL_REQUIRED
 *   → 10% của phần còn lại sau khuyến mãi (90.000). `voucherProducts: []` nghĩa là voucher áp cho
 *   mọi sản phẩm, nên `isVoucherApplicableFromOrderDetails` trả về true.
 * - `accumulatedPointsToUse` 20.000: lấy thẳng từ `orderData`.
 *
 * Tổng ba khoản = 39.000. Tổng phải trả = 100.000 - 10.000 - 9.000 - 20.000 = 61.000.
 *
 * Vẫn cần ÍT NHẤT một orderItem: nếu mảng rỗng, `page.tsx` coi như không có displayItems và bỏ
 * qua cả bước tính `cartTotals`, nên không khoản giảm giá nào tới được khối tổng tiền.
 */
const discountedOrder = {
  slug: 'order-x',
  // `subtotal` là số PHẢI TRẢ (API), `originalSubtotal` mới là số trước giảm —
  // xem `payment-page.tsx` dùng đúng cặp này cho hai dòng tương ứng.
  originalSubtotal: 100000,
  subtotal: 61000,
  orderItems: [
    {
      id: 'item-1',
      slug: 'item-1',
      quantity: 1,
      promotion: { type: 'per-product', value: 10 },
      variant: { price: 100000, product: { slug: 'product-1', name: 'Item 1' } },
    },
  ],
  voucher: {
    type: VOUCHER_TYPE.PERCENT_ORDER,
    applicabilityRule: APPLICABILITY_RULE.ALL_REQUIRED,
    value: 10,
    voucherProducts: [],
  },
  accumulatedPointsToUse: 20000,
  payment: { amount: 100000, qrCode: 'qr-order-x' },
} as unknown as IOrder

function renderWithOrder(order: IOrder, paymentMethod: PaymentMethod = PaymentMethod.BANK_TRANSFER) {
  const isBankTransfer = paymentMethod === PaymentMethod.BANK_TRANSFER
  useOrderFlowStore.setState({
    currentStep: OrderFlowStep.PAYMENT,
    paymentData: {
      orderSlug: 'order-x',
      paymentMethod,
      qrCode: isBankTransfer ? 'qr-order-x' : '',
      paymentSlug: 'payment-order-x',
      isQrValid: true,
      orderData: order,
    } as IPaymentData,
    isHydrated: true,
  })

  render(<CustomerDisplayPage />)
}

describe('CustomerDisplayPage - gộp dòng giảm giá', () => {
  beforeEach(() => {
    useOrderFlowStore.getState().clearAllData()
  })

  it('gộp giảm giá thành một dòng, không hiện nhãn của từng loại', () => {
    renderWithOrder(discountedOrder)

    expect(screen.getAllByText('order.discount')).toHaveLength(1)
    expect(screen.queryByText('order.loyaltyPoint')).not.toBeInTheDocument()
    expect(screen.queryByText('order.promotionDiscount')).not.toBeInTheDocument()
    expect(screen.queryByText('order.voucherDiscount')).not.toBeInTheDocument()
  })

  it('số tiền của dòng gộp bằng TỔNG cả ba khoản, không phải một khoản lẻ', () => {
    renderWithOrder(discountedOrder)

    // 10.000 (khuyến mãi) + 9.000 (voucher) + 20.000 (điểm tích lũy)
    expect(screen.getByText('-39,000 đ')).toBeInTheDocument()

    // Nếu một số hạng bị bỏ sót thì dòng gộp sẽ hiện đúng một trong các con số này.
    expect(screen.queryByText('-10,000 đ')).not.toBeInTheDocument()
    expect(screen.queryByText('-9,000 đ')).not.toBeInTheDocument()
    expect(screen.queryByText('-20,000 đ')).not.toBeInTheDocument()
    expect(screen.queryByText('-29,000 đ')).not.toBeInTheDocument()
    expect(screen.queryByText('-19,000 đ')).not.toBeInTheDocument()
    expect(screen.queryByText('-30,000 đ')).not.toBeInTheDocument()

    // Tổng phải trả vẫn trừ đủ cả ba khoản.
    expect(screen.getByText('61,000 đ')).toBeInTheDocument()
  })

  it('phí giao hàng vẫn là dòng riêng, không bị gộp vào giảm giá', () => {
    const orderWithDeliveryFee = {
      ...discountedOrder,
      deliveryFee: 15000,
      subtotal: 76000,
    } as unknown as IOrder

    renderWithOrder(orderWithDeliveryFee)

    expect(screen.getAllByText('order.discount')).toHaveLength(1)
    expect(screen.getByText('order.deliveryFee')).toBeInTheDocument()

    // Dòng gộp KHÔNG được cộng phí giao hàng vào (nó cộng thêm chứ không giảm đi)...
    expect(screen.getByText('-39,000 đ')).toBeInTheDocument()
    expect(screen.queryByText('-54,000 đ')).not.toBeInTheDocument()
    // ...và tổng phải trả thì có: 61.000 + 15.000.
    expect(screen.getByText('76,000 đ')).toBeInTheDocument()
  })

  it('có thẻ QR nhưng chỉ có khuyến mãi thì ghi đúng "Giảm giá khuyến mãi" như màn thu ngân', () => {
    const promotionOnly = {
      ...discountedOrder,
      voucher: null,
      accumulatedPointsToUse: 0,
      subtotal: 90000,
      payment: { amount: 90000, qrCode: 'qr-order-x' },
    } as unknown as IOrder

    renderWithOrder(promotionOnly)

    expect(screen.getByText('order.promotionDiscount')).toBeInTheDocument()
    expect(screen.getByText('-10,000 đ')).toBeInTheDocument()
    expect(screen.queryByText('order.discount')).not.toBeInTheDocument()
  })
})

describe('CustomerDisplayPage - tách dòng giảm giá khi không có thẻ QR', () => {
  beforeEach(() => {
    useOrderFlowStore.getState().clearAllData()
  })

  it('trả tiền mặt thì hiện từng loại với nhãn của màn thu ngân', () => {
    renderWithOrder(discountedOrder, PaymentMethod.CASH)

    expect(screen.getByText('order.promotionDiscount')).toBeInTheDocument()
    expect(screen.getByText('-10,000 đ')).toBeInTheDocument()
    expect(screen.getByText('order.voucher')).toBeInTheDocument()
    expect(screen.getByText('-9,000 đ')).toBeInTheDocument()
    expect(screen.getByText('order.loyaltyPoint')).toBeInTheDocument()
    expect(screen.getByText('-20,000 đ')).toBeInTheDocument()
    expect(screen.queryByText('order.discount')).not.toBeInTheDocument()
  })
})

describe('CustomerDisplayPage - giá gốc của món', () => {
  beforeEach(() => {
    useOrderFlowStore.getState().clearAllData()
  })

  it('món có khuyến mãi hiện giá gốc gạch ngang cạnh giá sau khuyến mãi', () => {
    renderWithOrder(discountedOrder, PaymentMethod.CASH)

    // 90,000 đ vừa là đơn giá vừa là thành tiền (số lượng 1).
    expect(screen.getAllByText('90,000 đ').length).toBeGreaterThanOrEqual(1)
    // 100,000 đ vừa là "Tổng tiền hàng" vừa là giá gốc của món; chỉ bản giá gốc bị gạch.
    const struck = screen.getAllByText('100,000 đ').filter((el) => el.classList.contains('line-through'))
    expect(struck).toHaveLength(1)
  })
})
