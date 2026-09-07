# Đồng nhất màn hình phụ + dứt vòng lặp #185 — Kế hoạch thực thi

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Dứt vòng lặp render React #185 khi cập nhật đơn đang hiện QR, và hợp lưu ba nhánh dẫn xuất dữ liệu của màn hình phụ thành một view-model duy nhất để ba màn thu ngân (menu đơn mới / thanh toán đơn mới / cập nhật đơn) hiển thị đồng nhất.

**Architecture:** Ba nguồn (ORDERING / PAYMENT / UPDATING) được chuẩn hoá về `IOrderDetail[]` rồi chạy qua đúng một đường tính `calculateOrderItemDisplay` → `calculatePlacedOrderTotals`, kết tinh trong hàm thuần `buildDisplayView`. `page.tsx` chỉ còn render view-model. Riêng vòng lặp #185 sửa hai lớp: store thôi hồi sinh payment đã bị BE huỷ, và trang thanh toán đổi điều kiện sync từ "so API với store" sang "so API với lần API gần nhất đã sync".

**Tech Stack:** React 18, TypeScript, Zustand (persist/localStorage), TanStack Query, Vitest + Testing Library, Tailwind.

**Spec:** `docs/superpowers/specs/2026-09-07-customer-display-unification-design.md`

## Global Constraints

- **Phạm vi sửa: chỉ trong `app/order-ui`.** Không đụng `order-api` dù nguyên nhân gốc của #185 có phần ở BE (`cancelPayment` soft-delete payment).
- **KHÔNG commit.** Người dùng tự commit ở cuối. Mọi task kết thúc bằng chạy test, không bằng `git commit`. Không `git add`, không tạo nhánh mới — đang ở `bugfix/TRE-478-FE-Fix-UI-Rendering-Stale-State-Issues-Upon-Order-Update`.
- Chạy test: `npx vitest run <path>` cho một file, `npm run test` cho toàn bộ.
- Comment trong repo này viết bằng tiếng Việt và ghi **lý do**, không ghi lại điều code đã nói. Giữ nguyên mọi comment sẵn có về ngân sách chiều cao, `min-h-0`, sàn 180px của ảnh QR trong `page.tsx` — chúng ghi lại những lần hỏng đã trả giá.
- Không sửa `src/utils/cart.ts`. Các hàm ở đó đang được nhiều màn khác gọi; mọi việc vá dữ liệu rơi phải nằm trong lớp chuẩn hoá mới.

---

### Task 1: Store thôi hồi sinh payment đã bị huỷ

Đây là gốc của #185. Làm trước để lỗi sập trang có thể kiểm chứng sớm.

**Files:**
- Modify: `src/stores/order-flow.store.ts:871-917` (`setOrderFromAPI`)
- Test: `src/stores/__tests__/order-flow-payment-cancelled.test.ts` (tạo mới)

**Interfaces:**
- Consumes: `initializePayment`, `updateQrCode`, `setOrderFromAPI` (đã có)
- Produces: `setOrderFromAPI` giữ nguyên chữ ký `(order: IOrder) => void`; đổi hành vi: khi `order.payment` vắng mặt thì `paymentData.orderData.payment`, `qrCode`, `isQrValid`, `paymentSlug`, `paymentAmount` đều bị dọn.

- [ ] **Step 1: Viết test thất bại**

Tạo `src/stores/__tests__/order-flow-payment-cancelled.test.ts`:

```ts
import { describe, it, expect, beforeEach } from 'vitest'

import { useOrderFlowStore } from '@/stores'
import { PaymentMethod } from '@/constants'
import { IOrder, IPayment } from '@/types'

const payment = { slug: 'pay-1', qrCode: 'QR-DATA', amount: 50000 } as IPayment
const orderWithPayment = { slug: 'order-a', subtotal: 50000, payment } as IOrder
/** Sau khi thu ngân sửa món, BE gọi cancelPayment -> soft delete -> GET order hết payment. */
const orderAfterEdit = { slug: 'order-a', subtotal: 70000 } as IOrder

describe('setOrderFromAPI khi BE đã huỷ payment', () => {
  beforeEach(() => {
    useOrderFlowStore.getState().clearAllData()
  })

  it('bỏ payment và dọn luôn QR khi API không còn trả payment', () => {
    const s = () => useOrderFlowStore.getState()
    s().initializePayment('order-a', PaymentMethod.BANK_TRANSFER)
    s().setOrderFromAPI(orderWithPayment)
    s().updateQrCode('QR-DATA')

    s().setOrderFromAPI(orderAfterEdit)

    expect(s().paymentData?.orderData?.payment).toBeUndefined()
    expect(s().paymentData?.qrCode).toBe('')
    expect(s().paymentData?.isQrValid).toBe(false)
    expect(s().paymentData?.paymentSlug).toBe('')
    expect(s().paymentData?.paymentAmount).toBe(0)
  })

  it('vẫn ghép QR của store vào khi API có payment nhưng chưa kèm QR', () => {
    const s = () => useOrderFlowStore.getState()
    s().initializePayment('order-a', PaymentMethod.BANK_TRANSFER)
    s().setOrderFromAPI(orderWithPayment)
    s().updateQrCode('QR-DATA')

    s().setOrderFromAPI({
      slug: 'order-a',
      subtotal: 50000,
      payment: { slug: 'pay-1', amount: 50000 } as IPayment,
    } as IOrder)

    expect(s().paymentData?.orderData?.payment?.qrCode).toBe('QR-DATA')
    expect(s().paymentData?.qrCode).toBe('QR-DATA')
  })
})
```

- [ ] **Step 2: Chạy test để chắc chắn nó đỏ**

Run: `npx vitest run src/stores/__tests__/order-flow-payment-cancelled.test.ts`
Expected: FAIL ở test đầu — `paymentData.orderData.payment` vẫn là `pay-1` vì nhánh hồi sinh còn đó. Test thứ hai PASS (hành vi này giữ nguyên).

- [ ] **Step 3: Sửa `setOrderFromAPI`**

Trong `src/stores/order-flow.store.ts`, thay toàn bộ thân hàm từ `const existingPayment = ...` tới trước `set({...})` bằng:

```ts
        const hasQrCodeInStore =
          !!paymentData.qrCode && paymentData.qrCode.trim() !== ''

        // API có payment: ưu tiên dùng từ API, chỉ ghép thêm QR của store khi API chưa trả.
        const mergedOrder =
          order.payment && hasQrCodeInStore && !order.payment.qrCode
            ? { ...order, payment: { ...order.payment, qrCode: paymentData.qrCode } }
            : order

        // API KHÔNG còn payment nghĩa là BE đã huỷ nó thật (sửa món -> cancelPayment ->
        // soft delete). `orderData` chỉ có DUY NHẤT hàm này ghi vào, còn `initiatePayment`
        // chỉ ghi `qrCode` chứ không ghi `orderData.payment` — nên payment đang nằm trong
        // store thì chắc chắn từng được API xác nhận. Vắng mặt bây giờ là bị xoá, không
        // phải trả thiếu tạm thời, nên nhánh "giữ payment cũ" ở đây trước kia không bảo vệ
        // được gì: nó chỉ hồi sinh một QR đã chết, ghi số tiền cũ, trên màn hình quay ra
        // quầy. Nặng hơn: `shouldSync` bên `payment-page` so API với store, nên giữ lại
        // làm điều kiện sync không bao giờ hội tụ và trang sập với React #185 (TRE-478).
        const paymentDropped = !mergedOrder.payment

        set({
          paymentData: {
            ...paymentData,
            // Giữ phương thức người dùng đang chọn; API có thể trả về giá trị cũ hơn
            // và làm UI nhảy ngược.
            paymentMethod: paymentData.paymentMethod,
            orderData: mergedOrder,
            paymentAmount: mergedOrder.payment?.amount || 0,
            paymentSlug: mergedOrder.payment?.slug || '',
            ...(paymentDropped ? { qrCode: '', isQrValid: false } : {}),
          },
          lastModified: moment().valueOf(),
        })
```

Xoá `IPayment` khỏi import nếu sau khi sửa không còn chỗ dùng (ESLint sẽ báo).

- [ ] **Step 4: Chạy lại test**

Run: `npx vitest run src/stores/__tests__/order-flow-payment-cancelled.test.ts`
Expected: PASS cả hai.

- [ ] **Step 5: Chạy các test store sẵn có để chắc không vỡ gì**

Run: `npx vitest run src/stores/__tests__`
Expected: PASS toàn bộ. Nếu `order-flow-payment-slug.test.ts` đỏ, đọc kỹ trước khi sửa test — nó đang giữ các quyết định của TRE-476.

---

### Task 2: Điều kiện sync hội tụ trên trang thanh toán

**Files:**
- Create: `src/app/system/payment/order-sync-signature.ts`
- Modify: `src/app/system/payment/payment-page.tsx:176-219` (bỏ `handleSyncOrderData` và các biến phụ trợ của nó)
- Test: `src/app/system/payment/__tests__/order-sync-signature.test.ts` (tạo mới)

**Interfaces:**
- Consumes: `setOrderFromAPI` từ Task 1
- Produces: `buildOrderSyncSignature(order: IOrder | null): string` — chuỗi rỗng khi `order` là null.

- [ ] **Step 1: Viết test thất bại**

Tạo `src/app/system/payment/__tests__/order-sync-signature.test.ts`:

```ts
import { describe, it, expect, beforeEach } from 'vitest'

import { useOrderFlowStore } from '@/stores'
import { PaymentMethod } from '@/constants'
import { IOrder, IPayment } from '@/types'
import { buildOrderSyncSignature } from '../order-sync-signature'

const payment = { slug: 'pay-1', qrCode: 'QR-DATA', amount: 50000 } as IPayment
const orderWithPayment = { slug: 'order-a', subtotal: 50000, payment } as IOrder
const orderAfterEdit = { slug: 'order-a', subtotal: 70000 } as IOrder

describe('buildOrderSyncSignature', () => {
  it('trả chuỗi rỗng khi chưa có order', () => {
    expect(buildOrderSyncSignature(null)).toBe('')
  })

  it('đổi khi payment bị huỷ, để một lần sync nữa được chạy', () => {
    expect(buildOrderSyncSignature(orderWithPayment)).not.toBe(
      buildOrderSyncSignature(orderAfterEdit),
    )
  })

  it('không đổi khi cùng một payload', () => {
    expect(buildOrderSyncSignature(orderWithPayment)).toBe(
      buildOrderSyncSignature({ ...orderWithPayment }),
    )
  })
})

/**
 * Hồi quy TRE-478. Bản cũ so `apiHasPayment !== storeHasPayment`, mà store được phép
 * bất đồng ý với API, nên vòng này chạy mãi và React ném #185. Chữ ký chỉ đọc payload
 * API nên luôn hội tụ.
 */
describe('vòng sync trên màn thanh toán', () => {
  beforeEach(() => {
    useOrderFlowStore.getState().clearAllData()
  })

  it('dừng sau đúng 1 lần khi BE huỷ payment của đơn đang hiện QR', () => {
    const s = () => useOrderFlowStore.getState()
    s().initializePayment('order-a', PaymentMethod.BANK_TRANSFER)
    s().setOrderFromAPI(orderWithPayment)
    s().updateQrCode('QR-DATA')

    let synced = buildOrderSyncSignature(orderWithPayment)
    let syncs = 0
    for (let i = 0; i < 50; i++) {
      const signature = buildOrderSyncSignature(orderAfterEdit)
      if (signature === synced) break
      synced = signature
      s().setOrderFromAPI(orderAfterEdit)
      syncs++
    }

    expect(syncs).toBe(1)
  })
})
```

- [ ] **Step 2: Chạy test để chắc chắn nó đỏ**

Run: `npx vitest run src/app/system/payment/__tests__/order-sync-signature.test.ts`
Expected: FAIL — không import được `buildOrderSyncSignature` (module chưa tồn tại).

- [ ] **Step 3: Tạo hàm chữ ký**

Tạo `src/app/system/payment/order-sync-signature.ts`:

```ts
import { IOrder } from '@/types'

/**
 * Chữ ký của một payload order từ API, dùng để quyết định có cần sync vào store không.
 *
 * Điều kiện sync cũ so API với STORE (`apiHasPayment !== storeHasPayment`). Store thì
 * được phép bất đồng ý với API — nó từng giữ lại payment đã bị BE huỷ — nên phép so ấy
 * không có điểm dừng: sync xong điều kiện vẫn đúng, mà mỗi lần sync lại tạo object mới
 * nên effect chạy lại, và React ném #185 giữa lúc thu ngân đang thu tiền (TRE-478).
 *
 * So API với LẦN API GẦN NHẤT ĐÃ SYNC thì luôn hội tụ, bất kể về sau store gộp dữ liệu
 * kiểu gì: một bất đồng thuận mới sẽ thoái hoá thành "không sync", không thành sập trang.
 *
 * Các trường được chọn là những thứ màn thanh toán và màn hình phụ thật sự đọc; thêm
 * trường vào đây là an toàn, bỏ bớt thì có nguy cơ bỏ lỡ một lần sync cần thiết.
 */
export function buildOrderSyncSignature(order: IOrder | null | undefined): string {
  if (!order) return ''

  return [
    order.slug,
    order.payment?.slug ?? 'none',
    order.subtotal ?? 0,
    order.orderItems?.length ?? 0,
    order.voucher?.slug ?? 'none',
    (order as { updatedAt?: string }).updatedAt ?? '',
  ].join('|')
}
```

- [ ] **Step 4: Chạy lại test**

Run: `npx vitest run src/app/system/payment/__tests__/order-sync-signature.test.ts`
Expected: PASS cả 4.

- [ ] **Step 5: Thay điều kiện sync trong `payment-page.tsx`**

Xoá `handleSyncOrderData`, `useEffect` gọi nó, và 4 biến chỉ phục vụ nó
(`paymentStoreVoucherSlug`, `orderVoucherSlug`, `paymentStoreUpdatedAt`, `orderUpdatedAt`).
Thêm import `buildOrderSyncSignature` từ `./order-sync-signature`, và thay bằng:

```ts
  const syncedSignatureRef = useRef<string>('')
  const orderSignature = buildOrderSyncSignature(orderData)

  // Đổi đơn thì chữ ký của đơn cũ không còn nghĩa gì.
  useEffect(() => {
    syncedSignatureRef.current = ''
  }, [slug])

  useEffect(() => {
    if (!orderData || !slug) return
    if (paymentData?.orderSlug !== slug) return
    if (orderSignature === syncedSignatureRef.current) return

    syncedSignatureRef.current = orderSignature
    setOrderFromAPI(orderData)
  }, [orderData, slug, paymentData?.orderSlug, orderSignature, setOrderFromAPI])
```

Bỏ `useCallback` khỏi import nếu không còn chỗ dùng.

- [ ] **Step 6: Kiểm tra biên dịch và lint**

Run: `npx tsc -b --noEmit 2>&1 | head -20` rồi `npm run lint`
Expected: không lỗi. Lỗi hay gặp: biến vừa xoá vẫn còn được tham chiếu ở dưới, hoặc import thừa.

- [ ] **Step 7: Chạy test màn hình phụ và màn thanh toán**

Run: `npx vitest run src/app/system/payment src/app/system/customer-display`
Expected: PASS toàn bộ. Task này chưa đụng màn hình phụ nên nếu nó đỏ là do Task 1 — đọc kỹ trước khi sửa test.

---

### Task 3: Hàm thuần `buildDisplayView`

Trái tim của việc đồng nhất. Task này chỉ tạo hàm và test, chưa nối vào UI.

**Files:**
- Create: `src/app/system/customer-display/display-view.ts`
- Test: `src/app/system/customer-display/__tests__/display-view.test.ts` (tạo mới)

**Interfaces:**
- Consumes: `transformOrderItemToOrderDetail`, `calculateOrderItemDisplay`, `calculatePlacedOrderTotals` từ `@/utils`; `maskPhoneNumber`, `shortenAddress`, `sumDiscounts` từ `./utils`
- Produces:
  - `type DisplayMode = 'ordering' | 'payment' | 'updating' | 'none'`
  - `interface IDisplayRow { key, name, note, quantity, unitPrice, lineTotal }`
  - `interface ICustomerDisplayView` (xem Step 3)
  - `buildDisplayView(input: IBuildDisplayViewInput): ICustomerDisplayView`

- [ ] **Step 1: Viết test thất bại**

Tạo `src/app/system/customer-display/__tests__/display-view.test.ts`:

```ts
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
```

- [ ] **Step 2: Chạy test để chắc chắn nó đỏ**

Run: `npx vitest run src/app/system/customer-display/__tests__/display-view.test.ts`
Expected: FAIL — không import được `buildDisplayView`.

- [ ] **Step 3: Viết `display-view.ts`**

Tạo `src/app/system/customer-display/display-view.ts`:

```ts
import {
  calculateOrderItemDisplay,
  calculatePlacedOrderTotals,
  transformOrderItemToOrderDetail,
} from '@/utils'
import { PaymentMethod } from '@/constants'
import { IOrder, IOrderDetail, IOrderItem, OrderTypeEnum } from '@/types'
import { IProduct } from '@/types/product.type'
import { IOrderingData, IPaymentData, IUpdatingData } from '@/stores'

import { maskPhoneNumber, shortenAddress, sumDiscounts } from './utils'

export type DisplayMode = 'ordering' | 'payment' | 'updating' | 'none'

export interface IDisplayRow {
  key: string
  name: string
  note: string
  quantity: number
  unitPrice: number
  lineTotal: number
}

export interface ICustomerDisplayView {
  mode: DisplayMode
  items: IDisplayRow[]
  customer: {
    name: string
    phone: string
    type: OrderTypeEnum | null
    tableName: string
    note: string
    deliveryAddress: string
    deliveryPhone: string
  }
  money: {
    subtotalBeforeDiscount: number
    discount: number
    deliveryFee: number
    grandTotal: number
    hasCustomPriceItems: boolean
  }
  qr: {
    code: string
    awaiting: boolean
    createdAt: string | null
  }
  masked: boolean
}

export interface IBuildDisplayViewInput {
  mode: DisplayMode
  orderingData: IOrderingData | null
  updatingData: IUpdatingData | null
  paymentData: IPaymentData | null
  /** Order từ API, ĐÃ lọc qua `pickOrderForSlug`. */
  apiOrder: IOrder | null
  /** Phí ship ở bước đặt món, tính sẵn bằng hook ngoài (mode khác truyền 0). */
  orderingDeliveryFee: number
  isRevealed: boolean
}

/**
 * Đưa món nháp về `IOrderDetail` để cả ba mode dùng chung một đường tính tiền.
 *
 * `transformOrderItemToOrderDetail` làm rơi ba thứ mà `calculateOrderItemDisplay` cần,
 * và không sửa được ở đó vì hàm đó đang phục vụ nhiều màn khác:
 *   - `isCustomPrice` / `customPrice`: món giá tuỳ chỉnh mất giá nhân viên nhập tay.
 *   - back-reference `variant.product`: menu API trả variant lồng trong product nên
 *     chiều ngược lại thường vắng, mà `calculateOrderItemDisplay` lại lấy CẢ `name` lẫn
 *     `productSlug` từ đó. Thiếu nó thì món ở bước đặt món rơi vào tên rỗng và không
 *     khớp được với `displayItem` — chính là lý do code cũ phải nuôi một nhánh
 *     `calculateCartItemDisplay` riêng cho giỏ hàng.
 */
function toOrderDetails(items: IOrderItem[]): IOrderDetail[] {
  return transformOrderItemToOrderDetail(items).map((detail, index) => {
    const raw = items[index]
    const variant = raw.variant

    return {
      ...detail,
      isCustomPrice: raw.isCustomPrice,
      customPrice: raw.customPrice,
      variant: {
        ...variant,
        product:
          variant?.product ??
          ({
            slug: raw.productSlug ?? raw.slug ?? '',
            name: raw.name ?? '',
          } as unknown as IProduct),
      },
    } as unknown as IOrderDetail
  })
}

export function buildDisplayView(
  input: IBuildDisplayViewInput,
): ICustomerDisplayView {
  const { mode, orderingData, updatingData, paymentData, apiOrder, isRevealed } =
    input

  const updateDraft = updatingData?.updateDraft ?? null
  const paymentOrder = paymentData?.orderData ?? apiOrder ?? null

  // ----- Nguồn theo mode -----
  const details: IOrderDetail[] =
    mode === 'ordering'
      ? toOrderDetails(orderingData?.orderItems ?? [])
      : mode === 'updating'
        ? toOrderDetails(updateDraft?.orderItems ?? [])
        : (paymentOrder?.orderItems ?? [])

  const voucher =
    mode === 'ordering'
      ? (orderingData?.voucher ?? null)
      : mode === 'updating'
        ? (updateDraft?.voucher ?? null)
        : (paymentOrder?.voucher ?? null)

  // Phí ship và điểm tích luỹ lấy đúng nguồn màn thu ngân tương ứng đang dùng, để số
  // khách NHÌN THẤY bằng đúng số khách TRẢ. `IOrderingData` không có trường phí ship
  // (chỉ có `deliveryDistance`) nên bước đặt món phải nhận từ ngoài vào.
  const deliveryFee =
    mode === 'ordering'
      ? input.orderingDeliveryFee
      : mode === 'updating'
        ? (updateDraft?.deliveryFee ?? 0)
        : (paymentOrder?.deliveryFee ?? 0)

  const accumulatedPointsToUse =
    mode === 'ordering'
      ? 0
      : mode === 'updating'
        ? (updatingData?.originalOrder?.accumulatedPointsToUse ?? 0)
        : (paymentOrder?.accumulatedPointsToUse ?? 0)

  // ----- Một đường tính duy nhất cho cả ba mode -----
  const displayItems = calculateOrderItemDisplay(details, voucher)
  const totals = calculatePlacedOrderTotals(
    displayItems,
    voucher,
    deliveryFee,
    accumulatedPointsToUse,
  )

  const hasCustomPriceItems = details.some(
    (item) =>
      (item as { isCustomPrice?: boolean }).isCustomPrice === true ||
      ((item as { customPrice?: number }).customPrice ?? 0) > 0,
  )

  const items: IDisplayRow[] = details.map((detail, index) => {
    const productSlug = detail.variant?.product?.slug ?? ''
    const shown = displayItems.find((di) => di.productSlug === productSlug)
    const custom = (detail as { customPrice?: number }).customPrice
    const isCustom =
      (detail as { isCustomPrice?: boolean }).isCustomPrice === true ||
      (custom ?? 0) > 0

    const unitPrice = isCustom
      ? (custom ?? 0)
      : (shown?.finalPrice ?? shown?.priceAfterPromotion ?? detail.variant?.price ?? 0)

    return {
      key: detail.id || detail.slug || `${productSlug}-${index}`,
      name: detail.variant?.product?.name ?? '',
      note: detail.note ?? '',
      quantity: detail.quantity ?? 0,
      unitPrice,
      lineTotal: unitPrice * (detail.quantity ?? 0),
    }
  })

  // Ở bước thanh toán, `subtotal` là con số API dùng để dựng mã QR, nên nó phải là con
  // số khách nhìn thấy — cộng lại ở client là chỗ sai với món giá tuỳ chỉnh và là chỗ
  // có thể lệch nếu backend đổi cách tính (TRE-476). Hai bước kia chưa có đơn trên
  // server nên buộc phải dùng số tính ở client.
  const grandTotal =
    mode === 'payment' && paymentOrder?.subtotal != null
      ? paymentOrder.subtotal
      : (totals?.finalTotal ?? 0)

  const subtotalBeforeDiscount =
    mode === 'payment' && paymentOrder?.originalSubtotal != null
      ? paymentOrder.originalSubtotal
      : (totals?.subTotalBeforeDiscount ?? 0)

  // ----- Thông tin khách -----
  const rawPhone =
    mode === 'ordering'
      ? (orderingData?.ownerPhoneNumber ?? '')
      : mode === 'updating'
        ? (updateDraft?.ownerPhoneNumber ?? '')
        : (paymentOrder?.owner?.phonenumber ?? '')

  const rawDeliveryPhone =
    mode === 'ordering'
      ? (orderingData?.deliveryPhone ?? '')
      : mode === 'updating'
        ? (updateDraft?.deliveryPhone ?? '')
        : (paymentOrder?.deliveryPhone ?? '')

  const rawAddress =
    mode === 'ordering'
      ? (orderingData?.deliveryAddress ?? '')
      : mode === 'updating'
        ? (updateDraft?.deliveryAddress ?? '')
        : (paymentOrder?.deliveryTo?.formattedAddress ?? '')

  const name =
    mode === 'ordering'
      ? (orderingData?.ownerFullName ?? '')
      : mode === 'updating'
        ? (updateDraft?.ownerFullName ?? '')
        : [paymentOrder?.owner?.firstName, paymentOrder?.owner?.lastName]
            .filter(Boolean)
            .join(' ')

  // Che là MẶC ĐỊNH của màn hình phụ, không còn là đặc lệ của bước thanh toán: màn này
  // quay ra quầy và người xếp hàng phía sau đọc được ở mọi bước. Khi khách cần soát thì
  // thu ngân bấm hé — nút đó nay có ở cả ba màn (xem `RevealOnCustomerDisplayButton`).
  const masked = !isRevealed

  return {
    mode,
    items,
    customer: {
      name,
      phone: masked ? maskPhoneNumber(rawPhone) : rawPhone,
      type:
        (mode === 'ordering'
          ? orderingData?.type
          : mode === 'updating'
            ? (updateDraft?.type as OrderTypeEnum)
            : (paymentOrder?.type as OrderTypeEnum)) ?? null,
      tableName:
        (mode === 'ordering'
          ? orderingData?.tableName
          : mode === 'updating'
            ? updateDraft?.tableName
            : paymentOrder?.table?.name) ?? '',
      note:
        (mode === 'ordering'
          ? orderingData?.description
          : mode === 'updating'
            ? updateDraft?.description
            : paymentOrder?.description) ?? '',
      deliveryAddress: masked
        ? (shortenAddress(rawAddress) ?? '')
        : rawAddress,
      deliveryPhone: masked ? maskPhoneNumber(rawDeliveryPhone) : rawDeliveryPhone,
    },
    money: {
      subtotalBeforeDiscount,
      discount: sumDiscounts(totals),
      deliveryFee,
      grandTotal,
      hasCustomPriceItems,
    },
    qr: {
      code: mode === 'payment' ? (paymentData?.qrCode || paymentOrder?.payment?.qrCode || '') : '',
      awaiting:
        mode === 'payment' &&
        paymentData?.paymentMethod === PaymentMethod.BANK_TRANSFER &&
        !(paymentData?.qrCode || paymentOrder?.payment?.qrCode),
      createdAt: paymentOrder?.createdAt ?? null,
    },
    masked,
  }
}
```

- [ ] **Step 4: Chạy lại test**

Run: `npx vitest run src/app/system/customer-display/__tests__/display-view.test.ts`
Expected: PASS toàn bộ. Nếu test "ba mode cho cùng bộ số tiền" đỏ vì lệch `items`, so từng trường: khả năng cao là `key` khác nhau giữa nháp và đơn server — nếu vậy, sửa test để so `items` bỏ `key` (dùng `.map(({ key: _k, ...rest }) => rest)`), vì `key` chỉ phục vụ React chứ không phải thứ khách nhìn thấy.

---

### Task 4: Hook gom input `useDisplayView`

**Files:**
- Create: `src/app/system/customer-display/use-display-view.ts`
- Test: `src/app/system/customer-display/__tests__/use-display-view.test.tsx` (tạo mới)

**Interfaces:**
- Consumes: `buildDisplayView`, `ICustomerDisplayView` từ Task 3; `pickOrderForSlug` từ `./utils`
- Produces: `useDisplayView(): { view: ICustomerDisplayView; orderSlug: string; isOrderLoading: boolean; refetchOrder: () => void }`

- [ ] **Step 1: Viết test thất bại**

Tạo `src/app/system/customer-display/__tests__/use-display-view.test.tsx`:

```tsx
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
})
```

- [ ] **Step 2: Chạy test để chắc chắn nó đỏ**

Run: `npx vitest run src/app/system/customer-display/__tests__/use-display-view.test.tsx`
Expected: FAIL — module `../use-display-view` chưa tồn tại.

- [ ] **Step 3: Viết hook**

Tạo `src/app/system/customer-display/use-display-view.ts`:

```ts
import { useOrderFlowStore, OrderFlowStep, useCustomerDisplaySignalStore, useUserStore } from '@/stores'
import { useOrderBySlug } from '@/hooks'
import { parseKm, useCalculateDeliveryFee } from '@/utils'
import { OrderTypeEnum } from '@/types'

import { buildDisplayView, DisplayMode, ICustomerDisplayView } from './display-view'
import { pickOrderForSlug } from './utils'

/**
 * Gom input cho `buildDisplayView`. Hook này cố ý mỏng: mọi quyết định nằm trong hàm
 * thuần để test được mà không cần render — đó là chỗ giữ tính đồng nhất giữa ba bước.
 */
export function useDisplayView(): {
  view: ICustomerDisplayView
  orderSlug: string
  isOrderLoading: boolean
  refetchOrder: ReturnType<typeof useOrderBySlug>['refetch']
} {
  const { orderingData, paymentData, updatingData, currentStep, isHydrated } =
    useOrderFlowStore()
  const { userInfo } = useUserStore()

  const revealUntil = useCustomerDisplaySignalStore((state) => state.revealUntil)
  const isRevealed = revealUntil != null && Date.now() < revealUntil

  const updateDraft = updatingData?.updateDraft ?? null
  const orderSlug = paymentData?.orderSlug || updateDraft?.slug || ''

  const shouldFetchOrder =
    (currentStep === OrderFlowStep.PAYMENT || currentStep === OrderFlowStep.UPDATING) &&
    orderSlug.trim() !== '' &&
    !!(paymentData || updatingData)

  const {
    data: order,
    refetch: refetchOrder,
    isLoading: isOrderLoading,
  } = useOrderBySlug(shouldFetchOrder ? orderSlug : '', { ignoreGlobalError: true })

  const apiOrder = shouldFetchOrder ? pickOrderForSlug(order?.result, orderSlug) : null

  // Phí ship ở bước đặt món phải tính đúng như màn giỏ hàng của thu ngân
  // (`cart-content.tsx:129-137`), nếu không khách nhìn thấy tổng NHỎ HƠN số thật sự thu.
  // Gate theo type: giỏ cũ trong localStorage có thể còn `deliveryDistance` sót lại.
  const chargesDelivery = orderingData?.type === OrderTypeEnum.DELIVERY
  const { deliveryFee: orderingDeliveryFee } = useCalculateDeliveryFee(
    chargesDelivery ? parseKm(orderingData?.deliveryDistance) || 0 : 0,
    chargesDelivery ? userInfo?.branch?.slug || '' : '',
  )

  const mode: DisplayMode =
    !isHydrated
      ? 'none'
      : currentStep === OrderFlowStep.PAYMENT && paymentData?.orderSlug
        ? 'payment'
        : currentStep === OrderFlowStep.UPDATING && (updateDraft?.orderItems?.length ?? 0) > 0
          ? 'updating'
          : currentStep === OrderFlowStep.ORDERING && (orderingData?.orderItems?.length ?? 0) > 0
            ? 'ordering'
            : 'none'

  const view = buildDisplayView({
    mode,
    orderingData: orderingData ?? null,
    updatingData: updatingData ?? null,
    paymentData: paymentData ?? null,
    apiOrder,
    orderingDeliveryFee: chargesDelivery ? orderingDeliveryFee || 0 : 0,
    isRevealed,
  })

  return { view, orderSlug, isOrderLoading, refetchOrder }
}
```

- [ ] **Step 4: Chạy lại test**

Run: `npx vitest run src/app/system/customer-display/__tests__/use-display-view.test.tsx`
Expected: PASS cả hai. Nếu `useCalculateDeliveryFee` không export từ `@/utils` như mock giả định, mở `src/utils/google-map.ts` xem đường export thật rồi sửa cả mock lẫn import cho khớp.

---

### Task 5: `page.tsx` render theo view-model

**Files:**
- Modify: `src/app/system/customer-display/page.tsx` (bỏ toàn bộ khối dẫn xuất, dòng ~30-340 và ~500-570; giữ nguyên phần JSX và mọi comment về layout)
- Test: `src/app/system/customer-display/__tests__/page-delivery-fee.test.tsx` (tạo mới)

**Interfaces:**
- Consumes: `useDisplayView` từ Task 4
- Produces: không có export mới.

- [ ] **Step 1: Viết test thất bại**

Tạo `src/app/system/customer-display/__tests__/page-delivery-fee.test.tsx`:

```tsx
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
```

- [ ] **Step 2: Chạy test để chắc chắn nó đỏ**

Run: `npx vitest run src/app/system/customer-display/__tests__/page-delivery-fee.test.tsx`
Expected: FAIL — dòng `order.deliveryFee` không có, và tổng đang là 50.000 chứ không phải 65.000.

- [ ] **Step 3: Nối `page.tsx` vào view-model**

Trong `src/app/system/customer-display/page.tsx`:

1. Thay cụm destructure store + `determineDataSource` + 9 khối `switch` (`currentOrderItems`, `currentVoucher`, `currentOwner`, `currentType`, `currentTable`, `currentDescription`, `currentDeliveryTo`, `currentDeliveryPhone`, `currentDeliveryFee`) + `displayItems` + `cartTotals` + `totalDiscount` + `grandTotal` + `subtotalBeforeDiscount` + `hasCustomPriceItems` + `shouldMaskPersonalInfo` + `displayOwnerPhone` + `displayDeliveryPhone` + `displayDeliveryAddress` bằng:

```ts
  const { view, orderSlug, isOrderLoading, refetchOrder } = useDisplayView()
  const { items, customer, money, qr } = view
```

2. Đổi tên tham chiếu trong JSX theo bảng:

| Cũ | Mới |
|---|---|
| `currentOrderItems` | `items` |
| `currentOwner?.firstName` + `lastName` | `customer.name` |
| `displayOwnerPhone` | `customer.phone` |
| `currentType` | `customer.type` |
| `currentTable?.name` | `customer.tableName` |
| `currentDescription` | `customer.note` |
| `displayDeliveryAddress` | `customer.deliveryAddress` |
| `displayDeliveryPhone` | `customer.deliveryPhone` |
| `currentDeliveryFee` | `money.deliveryFee` |
| `totalDiscount` | `money.discount` |
| `subtotalBeforeDiscount` | `money.subtotalBeforeDiscount` |
| `grandTotal` | `money.grandTotal` |
| `hasCustomPriceItems` | `money.hasCustomPriceItems` |
| `isRevealed` (badge "đang hé") | giữ nguyên, đọc từ signal store như cũ |

3. Vòng lặp render món: bỏ toàn bộ khối `if (dataSource === 'cart') ... else if ... else ...` và khối `displayItems?.find(...)`. Mỗi hàng nay đọc thẳng:

```tsx
{items.map((item) => (
  <tr key={item.key} ...>
    ...{item.name}...
    ...{item.note}...
    ...{formatCurrency(item.unitPrice)}...
    ...x{item.quantity}...
    ...{formatCurrency(item.lineTotal)}...
  </tr>
))}
```

4. `qrCode` / `isAwaitingQrCode` / `shouldShowQrCard` đọc từ `qr`:

```ts
  const qrCode = qr.code
  const isAwaitingQrCode = qr.awaiting && !isExpired
  const shouldShowQrCard = !!qrCode || isAwaitingQrCode
```

5. `CustomerDisplayCountdown` nhận `qr.createdAt || timeDefaultExpired`.

6. `hasAnyData` đổi thành:

```ts
  const hasAnyData =
    items.length > 0 ||
    !!customer.name ||
    !!customer.tableName ||
    !!customer.note ||
    !!qrCode
```

7. **Giữ nguyên** mọi comment về ngân sách chiều cao, `min-h-0`, sàn 180px, `whitespace-nowrap`, và các `useEffect` về `isExpired`, polling, `useCustomerDisplaySync`, tín hiệu `paidUntil`/`revealUntil`. Task này chỉ đổi nguồn dữ liệu, không đổi layout và không đổi vòng đời.

- [ ] **Step 4: Chạy test mới**

Run: `npx vitest run src/app/system/customer-display/__tests__/page-delivery-fee.test.tsx`
Expected: PASS.

- [ ] **Step 5: Chạy toàn bộ test màn hình phụ**

Run: `npx vitest run src/app/system/customer-display`
Expected: PASS trừ `page-privacy-masking.test.tsx` — file này sẽ đỏ ở test "hiện đầy đủ số điện thoại và địa chỉ ở bước đặt món", đúng như dự kiến vì §3.4 đảo hành vi đó. **Không sửa nó ở task này**; Task 6 xử lý.

- [ ] **Step 6: Kiểm tra biên dịch và lint**

Run: `npx tsc -b --noEmit 2>&1 | head -20` rồi `npm run lint`
Expected: không lỗi. Xoá các import đã thành thừa (`calculateCartItemDisplay`, `calculateCartTotals`, `calculateOrderItemDisplay`, `calculatePlacedOrderTotals`, `transformOrderItemToOrderDetail`, `maskPhoneNumber`, `shortenAddress`, `sumDiscounts`, `IDisplayCartItem`, `IDisplayOrderItem`, `VOUCHER_TYPE`, `pickOrderForSlug`, `useOrderBySlug` — tuỳ chỗ nào thật sự không còn dùng).

---

### Task 6: Che PII ở cả 3 màn + nút hé dùng chung

**Files:**
- Create: `src/components/app/button/reveal-on-customer-display.tsx`
- Modify: `src/components/app/button/index.ts` (thêm export)
- Modify: `src/app/system/payment/payment-page.tsx:624-641` (thay JSX nội tuyến)
- Modify: `src/app/system/menu/components/cart-content.tsx` (gắn nút)
- Modify: `src/app/system/update-order/components/update-order-content.tsx` (gắn nút)
- Modify: `src/app/system/customer-display/__tests__/page-privacy-masking.test.tsx:147-171` (viết lại test)

**Interfaces:**
- Consumes: `useCustomerDisplaySignalStore`, `REVEAL_DURATION_MS` từ `@/stores`
- Produces: `<RevealOnCustomerDisplayButton />` — không nhận prop nào.

- [ ] **Step 1: Viết lại test masking cho đúng quy tắc mới**

Trong `src/app/system/customer-display/__tests__/page-privacy-masking.test.tsx`, thay
test `'hiện đầy đủ số điện thoại và địa chỉ ở bước đặt món để khách soát'` bằng:

```tsx
  /**
   * TRE-478 đảo quyết định của TRE-476 ở điểm này, có chủ đích: màn hình phụ quay ra
   * quầy ở MỌI bước, không riêng bước thanh toán, nên che là mặc định. Khách vẫn soát
   * được vì nút "hé thông tin" nay có ở cả ba màn thu ngân, không chỉ màn thanh toán.
   */
  it('che số điện thoại và địa chỉ ở bước đặt món, hé khi thu ngân bấm', () => {
    useOrderFlowStore.setState({
      currentStep: OrderFlowStep.ORDERING,
      orderingData: {
        ...orderingDelivery,
        orderItems: [
          {
            id: 'item-1',
            slug: 'product-1',
            productSlug: 'product-1',
            name: 'Cà phê sữa',
            quantity: 1,
            originalPrice: 50000,
            note: '',
            promotion: null,
            promotionValue: 0,
            variant: { slug: 'variant-1', price: 50000, size: { name: 'M' } },
          },
        ],
      } as unknown as IOrderingData,
      isHydrated: true,
    })

    const { unmount } = render(<CustomerDisplayPage />)
    expect(screen.queryByText(PHONE)).not.toBeInTheDocument()
    expect(screen.queryByText(ADDRESS)).not.toBeInTheDocument()
    unmount()

    useCustomerDisplaySignalStore.getState().reveal()
    render(<CustomerDisplayPage />)
    expect(screen.getAllByText(PHONE).length).toBeGreaterThan(0)
    expect(screen.getByText(ADDRESS)).toBeInTheDocument()
  })
```

Đổi luôn tên `describe` ở dòng 61 thành `'CustomerDisplayPage - che thông tin cá nhân'` (bỏ chữ "ở bước thanh toán" — nay áp cho mọi bước).

- [ ] **Step 2: Chạy để xác nhận test mới xanh nhờ Task 3-5, không phải nhờ may**

Run: `npx vitest run src/app/system/customer-display/__tests__/page-privacy-masking.test.tsx`
Expected: PASS toàn bộ file. Che ở ORDERING đã do `masked = !isRevealed` trong `buildDisplayView` lo (Task 3). Nếu vẫn đỏ, lỗi nằm ở Task 5 chưa nối đúng `customer.phone`/`customer.deliveryAddress`.

- [ ] **Step 3: Tách nút hé thành component dùng chung**

Tạo `src/components/app/button/reveal-on-customer-display.tsx`:

```tsx
import { Eye } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui'
import { useCustomerDisplaySignalStore, REVEAL_DURATION_MS } from '@/stores'
import { showToast } from '@/utils'

/**
 * Màn hình phụ che SĐT và rút gọn địa chỉ ở MỌI bước vì nó quay ra quầy và người xếp
 * hàng phía sau đọc được. Che và soát loại trừ nhau trên cùng một màn hình cùng một lúc,
 * nên lối ra là tách theo thời gian: nút này hé đúng một nhịp ngắn rồi màn phụ tự che lại.
 *
 * Nút phải có mặt ở CẢ BA màn thu ngân (đặt món, thanh toán, cập nhật đơn). Thiếu ở màn
 * nào thì ở màn đó khách không còn cách nào soát lại số nhà và số điện thoại của mình —
 * mà gõ sai hai thứ đó là lỗi hỏng đơn giao hay gặp nhất (TRE-478).
 */
export default function RevealOnCustomerDisplayButton() {
  const { t } = useTranslation(['menu'])
  const { t: tToast } = useTranslation('toast')
  const { reveal } = useCustomerDisplaySignalStore()

  return (
    <Button
      variant="outline"
      size="sm"
      onClick={() => {
        reveal()
        showToast(
          tToast('toast.revealedOnCustomerDisplay', {
            seconds: REVEAL_DURATION_MS / 1000,
          }),
        )
      }}
    >
      <Eye className="mr-1.5 w-4 h-4" />
      {t('order.revealOnCustomerDisplay')}
    </Button>
  )
}
```

Thêm vào `src/components/app/button/index.ts` theo đúng kiểu export sẵn có của thư mục
(mở file đọc trước — nếu nó dùng `export { default as X } from './x'` thì theo kiểu đó).

- [ ] **Step 4: Thay JSX nội tuyến ở màn thanh toán**

Trong `src/app/system/payment/payment-page.tsx`, thay khối `<div className="flex justify-end">...</div>`
(dòng ~624-641) bằng:

```tsx
            <div className="flex justify-end">
              <RevealOnCustomerDisplayButton />
            </div>
```

Xoá `Eye` khỏi import `lucide-react` và `revealOnCustomerDisplay`/`REVEAL_DURATION_MS`
nếu không còn chỗ dùng (`signalPaid` thì vẫn còn dùng, giữ lại).

- [ ] **Step 5: Gắn nút vào màn menu đơn mới**

Trong `src/app/system/menu/components/cart-content.tsx`, đặt nút ngay phía trên khối
tổng tiền của giỏ, trong một `<div className="flex justify-end">`. Đọc JSX quanh chỗ
render `cartTotals` để chọn điểm chèn khớp với bố cục sẵn có.

- [ ] **Step 6: Gắn nút vào màn cập nhật đơn**

Trong `src/app/system/update-order/components/update-order-content.tsx`, đặt nút trong
khối footer thanh toán, cạnh `<OrderNoteInUpdateOrderInput>` (dòng ~303), cũng trong
`<div className="flex justify-end">`.

- [ ] **Step 7: Kiểm tra biên dịch, lint và chạy toàn bộ test**

Run: `npx tsc -b --noEmit 2>&1 | head -20`, `npm run lint`, rồi `npm run test`
Expected: xanh toàn bộ.

- [ ] **Step 8: Kiểm chứng bằng tay trên dev server**

Run: `npm run dev`, mở màn hình phụ ở một cửa sổ thứ hai.
Kiểm 5 điểm, đây là những thứ test không bắt được:
1. Bước đặt món đơn giao hàng: màn phụ hiện dòng phí ship, tổng tiền **bằng đúng** số trên màn thu ngân.
2. Bấm nút hé ở cả ba màn: SĐT/địa chỉ hiện đủ rồi tự che lại sau 10 giây.
3. Thanh toán chuyển khoản → hiện QR → sửa đơn (bớt 1 món, thêm 1 món) → bấm Cập nhật: **không sập trang**, và QR cũ biến mất thay vì nán lại.
4. Đơn có món giá tuỳ chỉnh: màn phụ ẩn khối giảm giá, tổng tiền là giá nhân viên nhập tay.
5. Màn phụ ở 1024×600 ngang: ảnh QR không bị co dưới sàn, khối tổng tiền không bị cắt đáy.

---

## Self-review

**Spec coverage:**

| Mục spec | Task |
|---|---|
| §3.1 chuẩn hoá món (3 chỗ rơi dữ liệu) | Task 3, `toOrderDetails` |
| §3.2 view-model + `qr.awaiting`/`masked`/branch slug | Task 3 (hình dạng), Task 4 (branch slug), Task 5 (render) |
| §3.3 quy tắc tiền (3 quy tắc) | Task 3 (quy tắc 1 và 3), Task 5 (quy tắc 2 — bỏ `currentDeliveryFee`) |
| §3.4 che PII + nút hé 3 màn | Task 3 (`masked`), Task 6 (nút) |
| §3.5 dứt #185 (2 lớp) | Task 1 (gốc), Task 2 (lớp chặn) |
| §5 test | Task 1,2,3,4,5,6 đều có; test masking viết lại ở Task 6 |
| §6 rủi ro giữ comment layout | Task 5 Step 3 mục 7 |

**Không còn placeholder.** Mọi step có lệnh chạy thật và code thật.

**Type consistency đã soát:** `buildDisplayView` / `IBuildDisplayViewInput` / `ICustomerDisplayView` / `IDisplayRow` / `DisplayMode` dùng đúng một tên xuyên Task 3-5; `buildOrderSyncSignature` đúng một tên ở Task 2.

**Một chỗ kế hoạch cố ý để mở:** điểm chèn chính xác của nút hé ở Task 6 Step 5-6 mô tả bằng mốc JSX chứ không bằng số dòng, vì hai file đó dài và số dòng sẽ trôi sau Task 5. Người thực thi phải mở đọc rồi chọn.
