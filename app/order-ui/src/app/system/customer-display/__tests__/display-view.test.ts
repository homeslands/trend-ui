import { describe, it, expect } from 'vitest'

import { IOrder, IOrderItem, OrderTypeEnum } from '@/types'
import { IOrderingData, IUpdatingData, IPaymentData } from '@/stores'
import { PaymentMethod } from '@/constants'
import { buildDisplayView, IBuildDisplayViewInput } from '../display-view'

const PHONE = '0900000001'
const ADDRESS = '123 Nguyễn Huệ, Phường Bến Nghé, Quận 1, TP.HCM'

/** Món nháp dựng ĐÚNG như `system-menus.tsx:82-99` tạo ra: variant KHÔNG có back-reference product. */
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

const emptyInput: IBuildDisplayViewInput = {
  mode: 'none',
  orderingData: null,
  updatingData: null,
  paymentData: null,
  apiOrder: null,
  orderingDeliveryFee: 0,
  isRevealed: false,
}

describe('buildDisplayView - chuẩn hoá món', () => {
  it('đọc được tên và giá món nháp dù variant thiếu back-reference product', () => {
    const view = buildDisplayView({
      ...emptyInput,
      mode: 'ordering',
      orderingData: {
        orderItems: [draftItem],
        type: OrderTypeEnum.AT_TABLE,
        voucher: null,
      } as unknown as IOrderingData,
    })

    expect(view.items).toHaveLength(1)
    expect(view.items[0].name).toBe('Cà phê sữa')
    expect(view.items[0].quantity).toBe(2)
    expect(view.items[0].unitPrice).toBe(25000)
    expect(view.items[0].lineTotal).toBe(50000)
    expect(view.money.subtotalBeforeDiscount).toBe(50000)
  })

  it('hai dòng cùng sản phẩm khác biến thể thì mỗi dòng giữ giá của chính nó', () => {
    const sizeM = { ...draftItem, id: 'item-m', variant: { slug: 'variant-m', price: 25000, size: { name: 'M' } } } as unknown as IOrderItem
    const sizeL = { ...draftItem, id: 'item-l', originalPrice: 39000, variant: { slug: 'variant-l', price: 39000, size: { name: 'L' } } } as unknown as IOrderItem

    const view = buildDisplayView({
      ...emptyInput,
      mode: 'ordering',
      orderingData: {
        orderItems: [sizeM, sizeL],
        type: OrderTypeEnum.AT_TABLE,
        voucher: null,
      } as unknown as IOrderingData,
    })

    expect(view.items).toHaveLength(2)
    expect(view.items[0].unitPrice).toBe(25000)
    expect(view.items[1].unitPrice).toBe(39000)
  })
})

describe('buildDisplayView - đồng nhất giữa 3 mode', () => {
  /** Cùng một đơn, chỉ khác nó đang nằm ở bước nào. */
  const items = [draftItem]
  const apiOrder = {
    slug: 'order-a',
    subtotal: 50000,
    originalSubtotal: 50000,
    deliveryFee: 0,
    accumulatedPointsToUse: 0,
    type: OrderTypeEnum.AT_TABLE,
    voucher: null,
    orderItems: [
      {
        id: 'item-1',
        slug: 'item-1',
        quantity: 2,
        note: '',
        variant: {
          slug: 'variant-1',
          price: 25000,
          size: { name: 'M' },
          product: { slug: 'product-1', name: 'Cà phê sữa' },
        },
      },
    ],
  } as unknown as IOrder

  it('ba mode cho cùng bộ số tiền', () => {
    const ordering = buildDisplayView({
      ...emptyInput,
      mode: 'ordering',
      orderingData: { orderItems: items, type: OrderTypeEnum.AT_TABLE, voucher: null } as unknown as IOrderingData,
    })
    const updating = buildDisplayView({
      ...emptyInput,
      mode: 'updating',
      updatingData: {
        originalOrder: apiOrder,
        updateDraft: { orderItems: items, type: OrderTypeEnum.AT_TABLE, voucher: null },
      } as unknown as IUpdatingData,
    })
    const payment = buildDisplayView({
      ...emptyInput,
      mode: 'payment',
      paymentData: { orderSlug: 'order-a', paymentMethod: PaymentMethod.BANK_TRANSFER, orderData: apiOrder } as unknown as IPaymentData,
      apiOrder,
    })

    const money = (v: { money: { subtotalBeforeDiscount: number; discount: number; deliveryFee: number; grandTotal: number } }) => v.money

    expect(money(ordering)).toEqual(money(updating))
    expect(money(updating)).toEqual(money(payment))
    expect(ordering.items).toEqual(updating.items)
    expect(updating.items).toEqual(payment.items)
  })
})

describe('buildDisplayView - tiền', () => {
  it('cộng phí giao hàng vào tổng ở bước đặt món, đúng số thu ngân đang thu', () => {
    const view = buildDisplayView({
      ...emptyInput,
      mode: 'ordering',
      orderingData: {
        orderItems: [draftItem],
        type: OrderTypeEnum.DELIVERY,
        voucher: null,
      } as unknown as IOrderingData,
      orderingDeliveryFee: 15000,
    })

    expect(view.money.deliveryFee).toBe(15000)
    expect(view.money.grandTotal).toBe(65000)
  })

  it('ở bước thanh toán lấy tổng từ server, không cộng lại ở client', () => {
    const view = buildDisplayView({
      ...emptyInput,
      mode: 'payment',
      paymentData: { orderSlug: 'order-a', paymentMethod: PaymentMethod.BANK_TRANSFER } as unknown as IPaymentData,
      apiOrder: {
        slug: 'order-a',
        subtotal: 111111,
        originalSubtotal: 222222,
        orderItems: [],
        voucher: null,
        type: OrderTypeEnum.AT_TABLE,
      } as unknown as IOrder,
    })

    expect(view.money.grandTotal).toBe(111111)
    expect(view.money.subtotalBeforeDiscount).toBe(222222)
  })

  it('món giá tuỳ chỉnh dùng giá nhân viên nhập tay, không dùng giá niêm yết', () => {
    const customItem = {
      id: 'item-custom',
      slug: 'product-custom',
      productSlug: 'product-custom',
      name: 'Đơn đặt riêng',
      quantity: 3,
      originalPrice: 0,
      note: '',
      promotion: null,
      promotionValue: 0,
      isCustomPrice: true,
      customPrice: 12000,
      variant: { slug: 'variant-custom', price: 0, size: { name: 'M' } },
    } as unknown as IOrderItem

    const view = buildDisplayView({
      ...emptyInput,
      mode: 'ordering',
      orderingData: {
        orderItems: [customItem],
        type: OrderTypeEnum.AT_TABLE,
        voucher: null,
      } as unknown as IOrderingData,
    })

    expect(view.money.hasCustomPriceItems).toBe(true)
    expect(view.items[0].unitPrice).toBe(12000)
    expect(view.items[0].lineTotal).toBe(36000)
  })

  it('món giá tuỳ chỉnh: TỔNG TIỀN cũng theo giá nhập tay, không theo giá tham khảo của variant', () => {
    const customItem = {
      id: 'item-custom',
      slug: 'product-custom',
      productSlug: 'product-custom',
      name: 'Đơn đặt riêng',
      quantity: 3,
      originalPrice: 12000,
      note: '',
      promotion: null,
      promotionValue: 0,
      isCustomPrice: true,
      customPrice: 12000,
      // Giá tham khảo còn sót trên variant — đúng cái từng làm tổng tiền nhảy sai.
      variant: { slug: 'variant-custom', price: 99000, size: { name: 'M' } },
    } as unknown as IOrderItem

    const view = buildDisplayView({
      ...emptyInput,
      mode: 'ordering',
      orderingData: {
        orderItems: [customItem],
        type: OrderTypeEnum.AT_TABLE,
        voucher: null,
      } as unknown as IOrderingData,
    })

    expect(view.items[0].lineTotal).toBe(36000)
    expect(view.money.grandTotal).toBe(36000)
    expect(view.money.subtotalBeforeDiscount).toBe(36000)
  })

  it('đơn giao hàng có món giá tuỳ chỉnh thì KHÔNG cộng phí ship — màn thu ngân cũng không cộng', () => {
    const customItem = {
      id: 'item-custom',
      slug: 'product-custom',
      productSlug: 'product-custom',
      name: 'Đơn đặt riêng',
      quantity: 3,
      originalPrice: 12000,
      note: '',
      promotion: null,
      promotionValue: 0,
      isCustomPrice: true,
      customPrice: 12000,
      variant: { slug: 'variant-custom', price: 99000, size: { name: 'M' } },
    } as unknown as IOrderItem

    const view = buildDisplayView({
      ...emptyInput,
      mode: 'ordering',
      orderingDeliveryFee: 15000,
      orderingData: {
        orderItems: [customItem],
        type: OrderTypeEnum.DELIVERY,
        voucher: null,
      } as unknown as IOrderingData,
    })

    expect(view.money.hasCustomPriceItems).toBe(true)
    expect(view.money.deliveryFee).toBe(0)
    expect(view.money.grandTotal).toBe(36000)
  })
})

describe('buildDisplayView - che thông tin cá nhân', () => {
  const orderingDelivery = {
    orderItems: [draftItem],
    type: OrderTypeEnum.DELIVERY,
    voucher: null,
    ownerFullName: 'Nguyen Van A',
    ownerPhoneNumber: PHONE,
    deliveryAddress: ADDRESS,
    deliveryPhone: PHONE,
  } as unknown as IOrderingData

  it('che ở bước đặt món, không còn là đặc lệ của bước thanh toán', () => {
    const view = buildDisplayView({ ...emptyInput, mode: 'ordering', orderingData: orderingDelivery })

    expect(view.customer.phone).not.toBe(PHONE)
    expect(view.customer.phone).toContain('***')
    expect(view.customer.deliveryAddress).not.toBe(ADDRESS)
  })

  it('hiện đủ khi thu ngân bấm hé', () => {
    const view = buildDisplayView({
      ...emptyInput,
      mode: 'ordering',
      orderingData: orderingDelivery,
      isRevealed: true,
    })

    expect(view.customer.phone).toBe(PHONE)
    expect(view.customer.deliveryAddress).toBe(ADDRESS)
  })
})

describe('buildDisplayView - phiên thanh toán còn sót lại', () => {
  it('mode none không được mượn dữ liệu của phiên thanh toán còn sót lại', () => {
    const view = buildDisplayView({
      ...emptyInput,
      mode: 'none',
      paymentData: {
        orderSlug: 'order-a',
        paymentMethod: PaymentMethod.BANK_TRANSFER,
        qrCode: 'QR-CU',
        orderData: {
          slug: 'order-a',
          subtotal: 50000,
          orderItems: [],
          owner: { firstName: 'Khach', lastName: 'Truoc', phonenumber: '0900000009' },
        },
      } as unknown as IPaymentData,
    })

    expect(view.items).toHaveLength(0)
    expect(view.customer.name).toBe('')
    expect(view.customer.phone).toBe('')
    expect(view.money.grandTotal).toBe(0)
    expect(view.qr.code).toBe('')
  })
})
