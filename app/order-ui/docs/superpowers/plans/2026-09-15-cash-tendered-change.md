# Nhập tiền khách đưa và tính tiền thừa · Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ở màn thanh toán của thu ngân, khi chọn tiền mặt, cho nhập số tiền khách đưa, hiện tiền thừa hoặc số còn thiếu, và hiện hai số này trên màn hình phụ của khách.

**Architecture:** Nguồn dữ liệu duy nhất là `paymentData.cashReceived` trong `useOrderFlowStore`. Store này được persist vào localStorage, nên màn hình phụ ở tab khác đọc được. Phần tính toán là hàm thuần trong `src/utils/cash-tendered.ts`. `StaffCashTenderedPanel` là component chỉ nhận props, được `payment-page` truyền vào cột phải của `StaffPaymentMethodSelect` qua prop mới `sidePanel`. `buildDisplayView` sinh thêm `view.cash` để màn hình phụ hiển thị.

**Tech Stack:** React 18 + TypeScript, Zustand (persist), react-number-format 5, shadcn/Radix + Tailwind, i18next, Vitest + Testing Library (jsdom).

**Spec:** `docs/superpowers/specs/2026-09-15-cash-tendered-change-design.md`

## Global Constraints

- Chỉ sửa trong `app/order-ui`. Không đổi `order-api`, không đổi request `initiatePayment`.
- Ô nhập **không bắt buộc**: `cashReceived = null` thì luồng thanh toán giống hệt hiện nay.
- Số cần thu: `subtotal < 2000` thì bằng `0`, ngược lại bằng `subtotal` (theo backend).
- Nhãn: "Tiền thừa" (`paymentMethod.cashChange`), "Còn thiếu" (`paymentMethod.cashShortage`). Namespace i18n là `menu`.
- Ngưỡng cảnh báo tiền thừa lớn: `>= 1.000.000`. Tối đa 10 chữ số. Tối đa 4 nút gợi ý.
- Hiển thị tiền bằng `formatCurrency` (`src/utils/formatCurrency.ts`, dạng `35,000 đ`).
- Màu dùng token theme (`primary`, `muted`, `destructive`, `border`). Cảnh báo dùng `orange-50/200/800` như banner voucher.
- Giữ nguyên `StaffPaymentMethodRadioGroup`.
- Commit message: `TaskId: TRE-479-FE (1) <mô tả tiếng Anh>`, dòng cuối `Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>`.
- Test dùng Vitest. Chạy một file: `npx vitest run <path>`.

## File Structure

| File | Loại | Trách nhiệm |
|---|---|---|
| `src/constants/payment.ts` | sửa | Hằng số tiền mặt |
| `src/utils/cash-tendered.ts` | tạo | Hàm thuần: số cần thu, trạng thái, gợi ý mệnh giá |
| `src/utils/index.ts` | sửa | Export `cash-tendered` |
| `src/utils/__tests__/cash-tendered.test.ts` | tạo | Unit test |
| `src/stores/order-flow.store.ts` | sửa | `cashReceived`, `setCashReceived`, quy tắc giữ/xoá |
| `src/stores/__tests__/order-flow-cash-received.test.ts` | tạo | Test store |
| `src/locales/vi/menu.json`, `src/locales/en/menu.json` | sửa | Key i18n |
| `src/app/system/payment/staff-cash-tendered-panel.tsx` | tạo | Component nhập tiền |
| `src/app/system/payment/__tests__/staff-cash-tendered-panel.test.tsx` | tạo | Test component |
| `src/components/app/select/staff-payment-method-select.tsx` | sửa | Prop `sidePanel` |
| `src/app/system/payment/payment-page.tsx` | sửa | Nối state, khoá nút, truyền panel |
| `src/app/system/customer-display/display-view.ts` | sửa | `view.cash` |
| `src/app/system/customer-display/__tests__/display-view.test.ts` | sửa | Test `view.cash` |
| `src/app/system/customer-display/page.tsx` | sửa | Render hai dòng tiền mặt |
| `src/app/system/customer-display/__tests__/page-cash-tendered.test.tsx` | tạo | Test render |

---

### Task 1: Hằng số và hàm tính tiền mặt

**Files:**
- Modify: `src/constants/payment.ts` (thêm vào cuối file)
- Create: `src/utils/cash-tendered.ts`
- Modify: `src/utils/index.ts` (thêm 1 dòng export)
- Test: `src/utils/__tests__/cash-tendered.test.ts`

**Interfaces:**
- Consumes: không có
- Produces:
  - `CASH_FREE_THRESHOLD = 2000`, `CASH_LARGE_CHANGE_WARNING = 1_000_000`, `CASH_SUGGESTION_STEPS = [50_000, 100_000, 500_000]`, `CASH_SUGGESTION_MILLION_STEP = 1_000_000`, `CASH_SUGGESTION_MAX = 4`, `CASH_MAX_DIGITS = 10` (export từ `@/constants`)
  - `type CashTenderStatus = 'empty' | 'short' | 'exact' | 'change' | 'large'`
  - `interface ICashTenderResult { status: CashTenderStatus; change: number; shortage: number }`
  - `getCashAmountDue(subtotal?: number | null): number`
  - `calculateCashTender(amountDue: number, received: number | null): ICashTenderResult`
  - `suggestCashAmounts(amountDue: number): number[]`
  - Tất cả export từ `@/utils`

- [ ] **Step 1: Viết test (sẽ fail)**

Tạo `src/utils/__tests__/cash-tendered.test.ts`:

```ts
import { describe, it, expect } from 'vitest'

import {
  calculateCashTender,
  getCashAmountDue,
  suggestCashAmounts,
} from '../cash-tendered'

describe('getCashAmountDue', () => {
  it('đơn dưới 2.000đ được miễn thu, giống backend ghi vào loss', () => {
    expect(getCashAmountDue(1999)).toBe(0)
    expect(getCashAmountDue(0)).toBe(0)
  })

  it('từ 2.000đ trở lên thì thu đúng subtotal', () => {
    expect(getCashAmountDue(2000)).toBe(2000)
    expect(getCashAmountDue(35000)).toBe(35000)
  })

  it('chưa có subtotal thì coi như 0', () => {
    expect(getCashAmountDue(undefined)).toBe(0)
    expect(getCashAmountDue(null)).toBe(0)
  })
})

describe('calculateCashTender', () => {
  it('chưa nhập thì là empty, không thừa không thiếu', () => {
    expect(calculateCashTender(35000, null)).toEqual({ status: 'empty', change: 0, shortage: 0 })
  })

  it('đưa thiếu thì báo số còn thiếu', () => {
    expect(calculateCashTender(35000, 20000)).toEqual({ status: 'short', change: 0, shortage: 15000 })
  })

  it('đưa đúng số tiền thì exact', () => {
    expect(calculateCashTender(35000, 35000)).toEqual({ status: 'exact', change: 0, shortage: 0 })
  })

  it('đưa dư thì trả tiền thừa', () => {
    expect(calculateCashTender(35000, 50000)).toEqual({ status: 'change', change: 15000, shortage: 0 })
  })

  it('tiền thừa từ 1.000.000đ trở lên thì là large', () => {
    expect(calculateCashTender(35000, 1035000)).toEqual({ status: 'large', change: 1000000, shortage: 0 })
    expect(calculateCashTender(35000, 1034999).status).toBe('change')
  })

  it('đưa 0đ cho đơn có tiền thì vẫn là thiếu, không phải empty', () => {
    expect(calculateCashTender(35000, 0)).toEqual({ status: 'short', change: 0, shortage: 35000 })
  })
})

describe('suggestCashAmounts', () => {
  it('đúng số tiền rồi làm tròn lên 50k, 100k, 500k', () => {
    expect(suggestCashAmounts(35000)).toEqual([35000, 50000, 100000, 500000])
  })

  it('bỏ giá trị trùng và bù bằng bội số 1 triệu', () => {
    expect(suggestCashAmounts(186000)).toEqual([186000, 200000, 500000, 1000000])
  })

  it('số tiền đã tròn thì không lặp lại chính nó', () => {
    expect(suggestCashAmounts(500000)).toEqual([500000, 1000000, 2000000, 3000000])
  })

  it('sát 1 triệu thì không lặp 1 triệu', () => {
    expect(suggestCashAmounts(999000)).toEqual([999000, 1000000, 2000000, 3000000])
  })

  it('luôn tăng dần, không trùng, tối đa 4, phần tử đầu là số cần thu', () => {
    for (const due of [2000, 35000, 49000, 186000, 600000, 1200000, 7350000]) {
      const amounts = suggestCashAmounts(due)
      expect(amounts[0]).toBe(due)
      expect(amounts.length).toBe(4)
      expect(new Set(amounts).size).toBe(amounts.length)
      expect([...amounts].sort((a, b) => a - b)).toEqual(amounts)
      amounts.slice(1).forEach((amount) => expect(amount).toBeGreaterThan(due))
    }
  })

  it('không có gợi ý khi được miễn thu', () => {
    expect(suggestCashAmounts(0)).toEqual([])
  })
})
```

- [ ] **Step 2: Chạy test, xác nhận fail**

Run: `npx vitest run src/utils/__tests__/cash-tendered.test.ts`
Expected: FAIL, lỗi không tìm thấy module `../cash-tendered`.

- [ ] **Step 3: Thêm hằng số**

Thêm vào cuối `src/constants/payment.ts`:

```ts
/** Đơn dưới mức này được backend miễn thu (ghi vào `loss`), xem `payment.service.ts` nhánh CASH. */
export const CASH_FREE_THRESHOLD = 2000

/** Tiền thừa từ mức này trở lên thì nhắc thu ngân kiểm tra gõ thừa số 0. */
export const CASH_LARGE_CHANGE_WARNING = 1_000_000

/** Các mệnh giá dùng để làm tròn lên khi gợi ý tiền khách đưa. */
export const CASH_SUGGESTION_STEPS = [50_000, 100_000, 500_000] as const

export const CASH_SUGGESTION_MILLION_STEP = 1_000_000

export const CASH_SUGGESTION_MAX = 4

export const CASH_MAX_DIGITS = 10
```

- [ ] **Step 4: Viết hàm**

Tạo `src/utils/cash-tendered.ts`:

```ts
import {
  CASH_FREE_THRESHOLD,
  CASH_LARGE_CHANGE_WARNING,
  CASH_SUGGESTION_MAX,
  CASH_SUGGESTION_MILLION_STEP,
  CASH_SUGGESTION_STEPS,
} from '@/constants'

export type CashTenderStatus = 'empty' | 'short' | 'exact' | 'change' | 'large'

export interface ICashTenderResult {
  status: CashTenderStatus
  change: number
  shortage: number
}

/** Số tiền thực thu khi trả tiền mặt. Phải khớp backend: đơn dưới 2.000đ được miễn. */
export function getCashAmountDue(subtotal?: number | null): number {
  if (subtotal == null || subtotal < CASH_FREE_THRESHOLD) return 0
  return subtotal
}

export function calculateCashTender(
  amountDue: number,
  received: number | null,
): ICashTenderResult {
  if (received == null) return { status: 'empty', change: 0, shortage: 0 }
  if (received < amountDue) {
    return { status: 'short', change: 0, shortage: amountDue - received }
  }

  const change = received - amountDue
  if (change === 0) return { status: 'exact', change: 0, shortage: 0 }

  return {
    status: change >= CASH_LARGE_CHANGE_WARNING ? 'large' : 'change',
    change,
    shortage: 0,
  }
}

/**
 * Gợi ý số tiền khách hay đưa: đúng số cần thu, rồi làm tròn lên theo từng mệnh giá.
 * Trùng thì bù bằng bội số 1 triệu, nên kết quả luôn tăng dần.
 */
export function suggestCashAmounts(amountDue: number): number[] {
  if (amountDue <= 0) return []

  const amounts = [amountDue]
  for (const step of CASH_SUGGESTION_STEPS) {
    const rounded = Math.ceil(amountDue / step) * step
    if (rounded > amountDue && !amounts.includes(rounded)) amounts.push(rounded)
  }

  let million =
    Math.floor(amountDue / CASH_SUGGESTION_MILLION_STEP) * CASH_SUGGESTION_MILLION_STEP +
    CASH_SUGGESTION_MILLION_STEP
  while (amounts.length < CASH_SUGGESTION_MAX) {
    if (!amounts.includes(million)) amounts.push(million)
    million += CASH_SUGGESTION_MILLION_STEP
  }

  return amounts.slice(0, CASH_SUGGESTION_MAX)
}
```

- [ ] **Step 5: Export qua `@/utils`**

Trong `src/utils/index.ts`, thêm ngay sau dòng `export * from './payment-resolver'`:

```ts
export * from './cash-tendered'
```

- [ ] **Step 6: Chạy test, xác nhận pass**

Run: `npx vitest run src/utils/__tests__/cash-tendered.test.ts`
Expected: PASS, 15 test.

- [ ] **Step 7: Commit**

```bash
git add src/constants/payment.ts src/utils/cash-tendered.ts src/utils/index.ts src/utils/__tests__/cash-tendered.test.ts
git commit -m "TaskId: TRE-479-FE (1) Add cash tendered calculation utilities

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>"
```

---

### Task 2: Lưu `cashReceived` trong order-flow store

**Files:**
- Modify: `src/stores/order-flow.store.ts`
  - `IPaymentData` (khoảng dòng 58-68)
  - khai báo action trong `IOrderFlowStore` (khoảng dòng 121-128)
  - `initializePayment`, `setPaymentData`, `updatePaymentMethod` (khoảng dòng 789-850)
- Test: `src/stores/__tests__/order-flow-cash-received.test.ts`

**Interfaces:**
- Consumes: không có
- Produces:
  - `IPaymentData.cashReceived?: number | null`
  - `useOrderFlowStore().setCashReceived(amount: number | null): void`

- [ ] **Step 1: Viết test (sẽ fail)**

Tạo `src/stores/__tests__/order-flow-cash-received.test.ts`:

```ts
import { describe, it, expect, beforeEach } from 'vitest'

import { useOrderFlowStore } from '@/stores'
import { PaymentMethod } from '@/constants'

const store = () => useOrderFlowStore.getState()

describe('order-flow store - tiền khách đưa (TRE-479)', () => {
  beforeEach(() => {
    store().clearAllData()
  })

  it('phiên thanh toán mới chưa có tiền khách đưa', () => {
    store().initializePayment('order-a', PaymentMethod.CASH)

    expect(store().paymentData?.cashReceived).toBeNull()
  })

  it('setCashReceived ghi và xoá được giá trị', () => {
    store().initializePayment('order-a', PaymentMethod.CASH)

    store().setCashReceived(50000)
    expect(store().paymentData?.cashReceived).toBe(50000)

    store().setCashReceived(null)
    expect(store().paymentData?.cashReceived).toBeNull()
  })

  it('setCashReceived không tạo phiên khi chưa có paymentData', () => {
    store().setCashReceived(50000)

    expect(store().paymentData).toBeNull()
  })

  it('giữ tiền khách đưa khi khởi tạo lại cùng đơn, cùng phương thức (áp voucher, điểm)', () => {
    store().initializePayment('order-a', PaymentMethod.CASH)
    store().setCashReceived(50000)

    store().initializePayment('order-a', PaymentMethod.CASH)

    expect(store().paymentData?.cashReceived).toBe(50000)
  })

  it('xoá tiền khách đưa khi chuyển sang đơn khác', () => {
    store().initializePayment('order-a', PaymentMethod.CASH)
    store().setCashReceived(50000)

    store().initializePayment('order-b', PaymentMethod.CASH)

    expect(store().paymentData?.cashReceived).toBeNull()
  })

  it('xoá tiền khách đưa khi khởi tạo lại cùng đơn nhưng khác phương thức', () => {
    store().initializePayment('order-a', PaymentMethod.CASH)
    store().setCashReceived(50000)

    store().initializePayment('order-a', PaymentMethod.BANK_TRANSFER)

    expect(store().paymentData?.cashReceived).toBeNull()
  })

  it('xoá tiền khách đưa khi đổi phương thức thanh toán', () => {
    store().initializePayment('order-a', PaymentMethod.CASH)
    store().setCashReceived(50000)

    store().updatePaymentMethod(PaymentMethod.BANK_TRANSFER)

    expect(store().paymentData?.cashReceived).toBeNull()
  })

  it('giữ tiền khách đưa khi chọn lại đúng phương thức đang dùng', () => {
    store().initializePayment('order-a', PaymentMethod.CASH)
    store().setCashReceived(50000)

    store().updatePaymentMethod(PaymentMethod.CASH)

    expect(store().paymentData?.cashReceived).toBe(50000)
  })

  it('clearPaymentData xoá luôn tiền khách đưa', () => {
    store().initializePayment('order-a', PaymentMethod.CASH)
    store().setCashReceived(50000)

    store().clearPaymentData()

    expect(store().paymentData).toBeNull()
  })
})
```

- [ ] **Step 2: Chạy test, xác nhận fail**

Run: `npx vitest run src/stores/__tests__/order-flow-cash-received.test.ts`
Expected: FAIL. `setCashReceived is not a function`, và các assert `toBeNull()` nhận `undefined`.

- [ ] **Step 3: Thêm trường vào `IPaymentData`**

Trong `src/stores/order-flow.store.ts`, sửa `IPaymentData`:

```ts
export interface IPaymentData {
  orderSlug: string
  paymentMethod: PaymentMethod
  transactionId?: string
  qrToken?: string
  qrCode: string
  paymentSlug: string
  orderData?: IOrder
  paymentAmount?: number
  isQrValid: boolean
  /** Tiền khách đưa khi trả tiền mặt, `null` là chưa nhập. Chỉ để tính tiền thừa, không gửi API (TRE-479). */
  cashReceived?: number | null
}
```

- [ ] **Step 4: Khai báo action**

Trong `IOrderFlowStore`, ngay sau dòng `setPaymentData: (data: Partial<IPaymentData>) => void` thêm:

```ts
  setCashReceived: (amount: number | null) => void
```

- [ ] **Step 5: Giữ hoặc xoá trong `initializePayment`**

Trong `initializePayment`, sửa object `newPaymentData`: tách phương thức ra biến, rồi thêm `cashReceived` vào cuối object.

```ts
        const nextPaymentMethod = paymentMethod || PaymentMethod.BANK_TRANSFER

        const newPaymentData: IPaymentData = {
          orderSlug,
          paymentMethod: nextPaymentMethod,
          qrCode: previous?.qrCode || '',
          paymentSlug: previous?.paymentSlug || '',
          isQrValid: previous?.isQrValid || false,
          // transactionId/qrToken là token định danh khách, không phụ thuộc số tiền, nên
          // vẫn phải giữ khi khởi tạo lại cùng đơn (lúc áp/huỷ điểm tích luỹ).
          transactionId: previous?.transactionId,
          qrToken: previous?.qrToken,
          orderData: previous?.orderData,
          paymentAmount: previous?.paymentAmount,
          // Áp voucher hay điểm sẽ khởi tạo lại cùng đơn: giữ số khách đưa để tiền thừa tự tính
          // lại. Khác đơn thì `previous` đã là undefined, khác phương thức thì bỏ (TRE-479).
          cashReceived:
            previous?.paymentMethod === nextPaymentMethod ? (previous.cashReceived ?? null) : null,
        }
```

- [ ] **Step 6: Thêm `setCashReceived`**

Ngay sau action `setPaymentData` (kết thúc bằng `},`), thêm:

```ts
      setCashReceived: (amount: number | null) => {
        const { paymentData } = get()
        if (!paymentData) return

        set({
          paymentData: {
            ...paymentData,
            cashReceived: amount,
          },
          lastModified: moment().valueOf(),
        })
      },
```

- [ ] **Step 7: Xoá khi đổi phương thức trong `updatePaymentMethod`**

Thay object `paymentData` bên trong `set(...)` của `updatePaymentMethod` bằng:

```ts
          paymentData: {
            ...paymentData,
            paymentMethod: method,
            transactionId,
            qrToken,
            // Số khách đưa chỉ có nghĩa với phương thức tiền mặt đang chọn (TRE-479).
            cashReceived:
              method === paymentData.paymentMethod ? (paymentData.cashReceived ?? null) : null,
          },
```

- [ ] **Step 8: Chạy test store, xác nhận pass và không làm hỏng test cũ**

Run: `npx vitest run src/stores/__tests__/`
Expected: PASS toàn bộ, gồm `order-flow-cash-received.test.ts` (9 test) và các file `order-flow-*.test.ts` sẵn có.

- [ ] **Step 9: Commit**

```bash
git add src/stores/order-flow.store.ts src/stores/__tests__/order-flow-cash-received.test.ts
git commit -m "TaskId: TRE-479-FE (1) Store cash received amount in payment flow state

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>"
```

---

### Task 3: Component `StaffCashTenderedPanel` và i18n

**Files:**
- Modify: `src/locales/vi/menu.json` (object `paymentMethod`, sau dòng `"cashMethodNote"`)
- Modify: `src/locales/en/menu.json` (object `paymentMethod`, sau dòng `"cashMethodNote"`, khoảng dòng 401)
- Create: `src/app/system/payment/staff-cash-tendered-panel.tsx`
- Test: `src/app/system/payment/__tests__/staff-cash-tendered-panel.test.tsx`

**Interfaces:**
- Consumes (Task 1): `calculateCashTender`, `suggestCashAmounts`, `formatCurrency` từ `@/utils`; `CASH_MAX_DIGITS` từ `@/constants`
- Produces:
  - `export default function StaffCashTenderedPanel(props: StaffCashTenderedPanelProps)`
  - `interface StaffCashTenderedPanelProps { amountDue: number; value: number | null; onChange: (value: number | null) => void; onSubmit?: () => void }`
  - Key i18n `menu:paymentMethod.cashReceived | cashAmountDue | cashReceivedPlaceholder | cashChange | cashShortage | cashShortageHint | cashLargeChangeWarning | cashFreeOrder | cashClear`

- [ ] **Step 1: Thêm key i18n tiếng Việt**

Trong `src/locales/vi/menu.json`, ngay sau dòng `"cashMethodNote": "...",` thêm:

```json
    "cashReceived": "Tiền khách đưa",
    "cashAmountDue": "Cần thu",
    "cashReceivedPlaceholder": "Nhập số tiền khác...",
    "cashChange": "Tiền thừa",
    "cashShortage": "Còn thiếu",
    "cashShortageHint": "Khách đưa chưa đủ. Nhập lại số tiền, hoặc xoá ô này nếu khách đưa đúng số tiền.",
    "cashLargeChangeWarning": "Tiền thừa {{amount}} khá lớn. Kiểm tra xem có gõ thừa số 0 không.",
    "cashFreeOrder": "Đơn dưới 2.000đ được miễn thu, không cần nhập tiền khách đưa.",
    "cashClear": "Xoá",
```

- [ ] **Step 2: Thêm key i18n tiếng Anh**

Trong `src/locales/en/menu.json`, ngay sau dòng `"cashMethodNote": "Note: For cash payments, ...",` thêm:

```json
    "cashReceived": "Cash received",
    "cashAmountDue": "Amount due",
    "cashReceivedPlaceholder": "Enter another amount...",
    "cashChange": "Change",
    "cashShortage": "Short by",
    "cashShortageHint": "Not enough cash. Re-enter the amount, or clear it if the customer paid the exact amount.",
    "cashLargeChangeWarning": "Change of {{amount}} is unusually large. Check for an extra zero.",
    "cashFreeOrder": "Orders under 2,000đ are not charged, so no cash is needed.",
    "cashClear": "Clear",
```

Kiểm tra JSON còn hợp lệ:
Run: `node -e "JSON.parse(require('fs').readFileSync('src/locales/vi/menu.json','utf8'));JSON.parse(require('fs').readFileSync('src/locales/en/menu.json','utf8'));console.log('ok')"`
Expected: `ok`

- [ ] **Step 3: Viết test component (sẽ fail)**

Tạo `src/app/system/payment/__tests__/staff-cash-tendered-panel.test.tsx`:

```tsx
import { useState } from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { formatCurrency } from '@/utils'
import StaffCashTenderedPanel from '../staff-cash-tendered-panel'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}))

/** Giữ state như payment-page để test gõ phím trên ô nhập có kiểm soát. */
function Harness({
  amountDue,
  initial = null,
  onChange = () => {},
  onSubmit,
}: {
  amountDue: number
  initial?: number | null
  onChange?: (value: number | null) => void
  onSubmit?: () => void
}) {
  const [value, setValue] = useState<number | null>(initial)
  return (
    <StaffCashTenderedPanel
      amountDue={amountDue}
      value={value}
      onChange={(next) => {
        setValue(next)
        onChange(next)
      }}
      onSubmit={onSubmit}
    />
  )
}

describe('StaffCashTenderedPanel', () => {
  it('hiện 4 nút gợi ý và bấm nút thì chọn đúng số tiền', async () => {
    const onChange = vi.fn()
    render(<Harness amountDue={35000} onChange={onChange} />)

    for (const amount of [35000, 50000, 100000, 500000]) {
      expect(screen.getByRole('button', { name: formatCurrency(amount) })).toBeInTheDocument()
    }

    await userEvent.click(screen.getByRole('button', { name: formatCurrency(50000) }))

    expect(onChange).toHaveBeenLastCalledWith(50000)
    expect(screen.getByRole('button', { name: formatCurrency(50000) })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText('paymentMethod.cashChange')).toBeInTheDocument()
    expect(screen.getByTestId('cash-tender-result')).toHaveTextContent(formatCurrency(15000))
  })

  it('gõ số tiền thì báo lên số nguyên, không có dấu phân cách', async () => {
    const onChange = vi.fn()
    render(<Harness amountDue={35000} onChange={onChange} />)

    await userEvent.type(screen.getByRole('textbox'), '200000')

    expect(onChange).toHaveBeenLastCalledWith(200000)
    expect(screen.getByTestId('cash-tender-result')).toHaveTextContent(formatCurrency(165000))
  })

  it('đưa thiếu thì hiện còn thiếu và gợi ý sửa', () => {
    render(<Harness amountDue={35000} initial={20000} />)

    expect(screen.getByText('paymentMethod.cashShortage')).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('paymentMethod.cashShortageHint')
    expect(screen.getByTestId('cash-tender-result')).toHaveTextContent(formatCurrency(15000))
  })

  it('tiền thừa lớn thì nhắc kiểm tra', () => {
    render(<Harness amountDue={35000} initial={1035000} />)

    expect(screen.getByText('paymentMethod.cashLargeChangeWarning')).toBeInTheDocument()
  })

  it('Enter gọi xác nhận khi đủ tiền, không gọi khi thiếu', async () => {
    const onSubmit = vi.fn()
    const { unmount } = render(<Harness amountDue={35000} initial={50000} onSubmit={onSubmit} />)

    await userEvent.type(screen.getByRole('textbox'), '{Enter}')
    expect(onSubmit).toHaveBeenCalledTimes(1)
    unmount()

    const onSubmitShort = vi.fn()
    render(<Harness amountDue={35000} initial={20000} onSubmit={onSubmitShort} />)
    await userEvent.type(screen.getByRole('textbox'), '{Enter}')
    expect(onSubmitShort).not.toHaveBeenCalled()
  })

  it('nút xoá đưa về chưa nhập', async () => {
    const onChange = vi.fn()
    render(<Harness amountDue={35000} initial={50000} onChange={onChange} />)

    await userEvent.click(screen.getByRole('button', { name: 'paymentMethod.cashClear' }))

    expect(onChange).toHaveBeenLastCalledWith(null)
    expect(screen.queryByRole('button', { name: 'paymentMethod.cashClear' })).not.toBeInTheDocument()
  })

  it('đơn được miễn thu thì không có ô nhập', () => {
    render(<Harness amountDue={0} />)

    expect(screen.getByText('paymentMethod.cashFreeOrder')).toBeInTheDocument()
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
  })
})
```

- [ ] **Step 4: Chạy test, xác nhận fail**

Run: `npx vitest run src/app/system/payment/__tests__/staff-cash-tendered-panel.test.tsx`
Expected: FAIL, không tìm thấy module `../staff-cash-tendered-panel`.

- [ ] **Step 5: Viết component**

Tạo `src/app/system/payment/staff-cash-tendered-panel.tsx`:

```tsx
import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { NumericFormat } from 'react-number-format'

import { Button, Input } from '@/components/ui'
import { CASH_MAX_DIGITS } from '@/constants'
import { cn } from '@/lib/utils'
import { calculateCashTender, formatCurrency, suggestCashAmounts } from '@/utils'

interface StaffCashTenderedPanelProps {
  amountDue: number
  value: number | null
  onChange: (value: number | null) => void
  /** Gọi khi thu ngân nhấn Enter trong ô nhập và số tiền không thiếu. */
  onSubmit?: () => void
}

const INPUT_ID = 'cash-received-input'

export default function StaffCashTenderedPanel({
  amountDue,
  value,
  onChange,
  onSubmit,
}: StaffCashTenderedPanelProps) {
  const { t } = useTranslation('menu')
  const inputRef = useRef<HTMLInputElement>(null)

  // Thu ngân vừa chọn tiền mặt là sắp gõ số khách đưa.
  useEffect(() => {
    inputRef.current?.focus()
  }, [])

  if (amountDue <= 0) {
    return (
      <div className="p-3 text-sm rounded-md bg-muted text-muted-foreground">
        {t('paymentMethod.cashFreeOrder')}
      </div>
    )
  }

  const { status, change, shortage } = calculateCashTender(amountDue, value)
  const isShort = status === 'short'
  const hasChange = status === 'change' || status === 'large'

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2 justify-between items-baseline">
        <label htmlFor={INPUT_ID} className="text-sm font-semibold">
          {t('paymentMethod.cashReceived')}
        </label>
        <span className="text-sm text-muted-foreground">
          {t('paymentMethod.cashAmountDue')}{' '}
          <span className="font-bold tabular-nums text-primary">{formatCurrency(amountDue)}</span>
        </span>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {suggestCashAmounts(amountDue).map((amount) => {
          const isSelected = value === amount
          return (
            <Button
              key={amount}
              type="button"
              variant="outline"
              aria-pressed={isSelected}
              className={cn(
                'h-11 tabular-nums',
                isSelected && 'border-primary bg-primary/10 text-primary hover:bg-primary/10 hover:text-primary',
              )}
              onClick={() => onChange(amount)}
            >
              {formatCurrency(amount)}
            </Button>
          )
        })}
      </div>

      <div className="relative">
        <NumericFormat
          id={INPUT_ID}
          getInputRef={inputRef}
          customInput={Input}
          value={value ?? ''}
          thousandSeparator
          allowNegative={false}
          decimalScale={0}
          inputMode="numeric"
          autoComplete="off"
          placeholder={t('paymentMethod.cashReceivedPlaceholder')}
          aria-invalid={isShort}
          className={cn(
            'pr-20 h-12 text-lg tabular-nums',
            isShort && 'border-destructive focus-visible:ring-destructive',
          )}
          isAllowed={({ value: raw }) => raw.length <= CASH_MAX_DIGITS}
          // Chỉ báo lên khi người dùng gõ; đổi `value` từ nút gợi ý không được bắn ngược lại.
          onValueChange={({ floatValue }, { source }) => {
            if (source === 'event') onChange(floatValue ?? null)
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !isShort) onSubmit?.()
          }}
        />
        {value != null && (
          <button
            type="button"
            className="absolute right-9 top-1/2 px-1 text-xs -translate-y-1/2 text-muted-foreground hover:text-foreground"
            onClick={() => {
              onChange(null)
              inputRef.current?.focus()
            }}
          >
            {t('paymentMethod.cashClear')}
          </button>
        )}
        <span
          aria-hidden="true"
          className="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none text-muted-foreground"
        >
          đ
        </span>
      </div>

      {isShort && (
        <p role="alert" className="px-3 py-2 text-xs rounded-md bg-destructive/10 text-destructive">
          {t('paymentMethod.cashShortageHint')}
        </p>
      )}
      {status === 'large' && (
        <p className="px-3 py-2 text-xs text-orange-800 bg-orange-50 rounded-md border border-orange-200">
          {t('paymentMethod.cashLargeChangeWarning', { amount: formatCurrency(change) })}
        </p>
      )}

      <div className="flex justify-between items-baseline pt-3 border-t border-dashed">
        <span className={cn('text-base font-medium text-muted-foreground', isShort && 'text-destructive')}>
          {isShort ? t('paymentMethod.cashShortage') : t('paymentMethod.cashChange')}
        </span>
        <span
          data-testid="cash-tender-result"
          className={cn(
            'text-2xl font-extrabold tabular-nums',
            status === 'empty' && 'text-muted-foreground',
            hasChange && 'text-primary',
            isShort && 'text-destructive',
          )}
        >
          {formatCurrency(isShort ? shortage : change)}
        </span>
      </div>
    </div>
  )
}
```

- [ ] **Step 6: Chạy test, xác nhận pass**

Run: `npx vitest run src/app/system/payment/__tests__/staff-cash-tendered-panel.test.tsx`
Expected: PASS, 7 test.

Nếu test "gõ số tiền" fail vì `NumericFormat` báo `source` khác `'event'` trong jsdom, **đừng bỏ điều kiện `source`**. Hãy log `sourceInfo` để xem giá trị thực, rồi sửa điều kiện cho đúng.

- [ ] **Step 7: Commit**

```bash
git add src/locales/vi/menu.json src/locales/en/menu.json src/app/system/payment/staff-cash-tendered-panel.tsx src/app/system/payment/__tests__/staff-cash-tendered-panel.test.tsx
git commit -m "TaskId: TRE-479-FE (1) Add staff cash tendered panel

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>"
```

---

### Task 4: Đưa panel vào màn thanh toán

**Files:**
- Modify: `src/components/app/select/staff-payment-method-select.tsx` (toàn bộ file, 85 dòng)
- Modify: `src/app/system/payment/payment-page.tsx`
  - import dòng 13 và 26-27
  - destructure store dòng 56-66
  - sau `isPointReady` dòng 128-130
  - `handleConfirmPayment` dòng 431-433
  - `<StaffPaymentMethodSelect>` dòng 926-936
  - nút "Thanh toán" dòng 990-997

**Interfaces:**
- Consumes (Task 1): `getCashAmountDue`, `calculateCashTender` từ `@/utils`. (Task 2): `setCashReceived`, `paymentData.cashReceived`. (Task 3): `StaffCashTenderedPanel` với props `{ amountDue, value, onChange, onSubmit }`.
- Produces: `StaffPaymentMethodSelect` nhận thêm `sidePanel?: ReactNode`

- [ ] **Step 1: Thêm slot `sidePanel` vào `StaffPaymentMethodSelect`**

Thay toàn bộ nội dung `src/components/app/select/staff-payment-method-select.tsx` bằng:

```tsx
import type { ReactNode } from 'react'
import { CircleAlert } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { StaffPaymentMethodRadioGroup } from '@/components/app/radio'
import { Label } from '@/components/ui'
import { formatCurrency } from '@/utils'
import { PaymentMethod } from '@/constants'
import { IOrder } from '@/types'

interface PaymentMethodSelectProps {
  order?: IOrder
  paymentMethod: PaymentMethod[]
  defaultMethod: PaymentMethod | null
  disabledMethods: PaymentMethod[]
  disabledReasons?: Record<PaymentMethod, string>
  qrCode?: string
  total?: number
  onSubmit?: (paymentMethod: PaymentMethod, transactionId?: string, qrToken?: string) => void
  initialQrToken?: string
  /**
   * Nội dung cột phải cho phương thức đang chọn (vd. ô tiền khách đưa khi trả tiền mặt).
   * Được ưu tiên hơn mã QR: `qrCode` có thể vẫn còn từ lần tạo QR trước dù đã đổi phương thức.
   */
  sidePanel?: ReactNode
}

export default function StaffPaymentMethodSelect({
  order,
  paymentMethod,
  defaultMethod,
  disabledMethods,
  disabledReasons,
  qrCode,
  total,
  onSubmit,
  initialQrToken,
  sidePanel,
}: PaymentMethodSelectProps) {
  const { t } = useTranslation('menu')
  const hasSideColumn = !!sidePanel || !!qrCode

  return (
    <div className="flex flex-col gap-2 mt-6 w-full rounded-md border bg-background">
      <div className="flex flex-col gap-1 p-4 bg-muted">
        <Label className="text-md">{t('paymentMethod.title')}</Label>
        <span className='text-xs text-muted-foreground'>
          ({t('paymentMethod.cashMethodNote')})
        </span>
      </div>
      <div
        className={`grid ${hasSideColumn ? 'grid-cols-1 lg:grid-cols-2' : 'grid-cols-1'}`}
      >
        <div className="flex flex-col col-span-1">
          <div className="p-4">
            <StaffPaymentMethodRadioGroup
              order={order}
              defaultValue={defaultMethod}
              disabledMethods={disabledMethods}
              disabledReasons={disabledReasons}
              onSubmit={onSubmit}
              initialQrToken={initialQrToken}
            />
          </div>
          <div className="flex items-center gap-1 px-4 pb-4 text-[0.5rem] text-muted-foreground">
            <CircleAlert size={12} className="text-blue-500" />
            {t('paymentMethod.bankTransferProcessing')}
          </div>
        </div>
        {sidePanel ? (
          <div className="col-span-1 p-4 border-t lg:border-t-0 lg:border-l">
            {sidePanel}
          </div>
        ) : (
          qrCode && paymentMethod[0] === PaymentMethod.BANK_TRANSFER && (
            <div className="col-span-1 pb-4">
              <div className="flex flex-col justify-center items-center">
                <img src={qrCode} alt="QR Code" className="w-2/5" />
                <div className="flex flex-col gap-2 justify-center items-center">
                  <div className="text-sm">
                    {t('paymentMethod.total')}
                    <span className="text-lg font-bold">
                      {formatCurrency(total || 0)}
                    </span>
                  </div>
                  <div className="flex gap-1 items-center px-4 text-xs text-muted-foreground">
                    <CircleAlert size={12} className="text-blue-500" />
                    {t('paymentMethod.paymentNote')}
                  </div>
                </div>
              </div>
            </div>
          )
        )}
      </div>
    </div>
  )
}
```

Không truyền `sidePanel` thì DOM giống hệt trước: điều kiện chia cột vẫn là `!!qrCode`, nhánh QR giữ nguyên.

- [ ] **Step 2: Import ở `payment-page.tsx`**

Dòng 13, thêm hai hàm vào import `@/utils`:

```ts
import { calculateCashTender, calculateOrderItemDisplay, calculatePlacedOrderTotals, formatCurrency, getCashAmountDue, loadDataToPrinter, showToast } from '@/utils'
```

Sau dòng 27 (`import { buildOrderSyncSignature } from './order-sync-signature'`), thêm:

```ts
import StaffCashTenderedPanel from './staff-cash-tendered-panel'
```

- [ ] **Step 3: Lấy `setCashReceived` từ store**

Trong khối destructure `useOrderFlowStore()` (dòng 56-66), thêm `setCashReceived` vào sau `setOrderFromAPI`:

```ts
  const {
    currentStep,
    paymentData,
    isHydrated,
    initializePayment,
    setCurrentStep,
    updatePaymentMethod,
    updateQrCode,
    setOrderFromAPI,
    setCashReceived,
    clearPaymentData
  } = useOrderFlowStore()
```

- [ ] **Step 4: Tính trạng thái tiền mặt**

Ngay sau khối `const isPointReady = ...` (dòng 128-130), thêm:

```ts
  // Tiền khách đưa chỉ để thu ngân thối cho đúng, không gửi API. Bỏ trống thì thanh toán như cũ,
  // đã nhập mà thiếu thì chặn (TRE-479).
  const cashAmountDue = getCashAmountDue(orderData?.subtotal)
  const cashTender = calculateCashTender(cashAmountDue, paymentData?.cashReceived ?? null)
  const isCashShortage = paymentMethod === PaymentMethod.CASH && cashTender.status === 'short'
```

- [ ] **Step 5: Chặn xác nhận khi thiếu tiền**

Trong `handleConfirmPayment`, ngay sau dòng `if (!slug || !paymentMethod) return`, thêm:

```ts
    if (isCashShortage) return
```

- [ ] **Step 6: Truyền panel vào `StaffPaymentMethodSelect`**

Thay khối `<StaffPaymentMethodSelect ... />` (dòng 926-936) bằng:

```tsx
            <StaffPaymentMethodSelect
              order={order?.result}
              paymentMethod={effectiveMethods}
              defaultMethod={paymentMethod as PaymentMethod}
              disabledMethods={disabledMethods}
              disabledReasons={reasonMap}
              qrCode={hasValidPaymentAndQr ? qrCode : ''}
              total={order.result ? order.result.subtotal : 0}
              onSubmit={handleSelectPaymentMethod}
              initialQrToken={paymentData?.qrToken}
              sidePanel={
                paymentMethod === PaymentMethod.CASH ? (
                  <StaffCashTenderedPanel
                    amountDue={cashAmountDue}
                    value={paymentData?.cashReceived ?? null}
                    onChange={setCashReceived}
                    onSubmit={() => {
                      if (!isPendingInitiatePayment) handleConfirmPayment()
                    }}
                  />
                ) : undefined
              }
            />
```

- [ ] **Step 7: Khoá nút "Thanh toán" khi thiếu tiền**

Trong nút xác nhận (dòng 990-997), sửa `disabled`:

```tsx
                  <Button
                    disabled={isDisabled || isPendingInitiatePayment || !isPointReady || isCashShortage}
                    className="w-fit"
                    onClick={handleConfirmPayment}
                  >
```

- [ ] **Step 8: Kiểm tra type và lint**

Run: `npx tsc -b && npm run lint`
Expected: không có lỗi.

- [ ] **Step 9: Chạy lại test của thư mục payment**

Run: `npx vitest run src/app/system/payment`
Expected: PASS (`order-sync-signature`, `use-clear-payment-data-on-leave`, `staff-cash-tendered-panel`).

- [ ] **Step 10: Commit**

```bash
git add src/components/app/select/staff-payment-method-select.tsx src/app/system/payment/payment-page.tsx
git commit -m "TaskId: TRE-479-FE (1) Show cash tendered panel on staff payment page

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>"
```

---

### Task 5: `view.cash` trong `buildDisplayView`

**Files:**
- Modify: `src/app/system/customer-display/display-view.ts`
  - import dòng 1-5
  - interface `ICustomerDisplayView` dòng 24-50
  - sau `grandTotal` dòng 230-233
  - object trả về (cuối hàm, sau `qr: {...}`)
- Test: `src/app/system/customer-display/__tests__/display-view.test.ts` (thêm `describe` ở cuối file)

**Interfaces:**
- Consumes (Task 1): `getCashAmountDue`, `calculateCashTender`. (Task 2): `IPaymentData.cashReceived`.
- Produces: `ICustomerDisplayView.cash: { received: number; change: number; shortage: number } | null`

- [ ] **Step 1: Viết test (sẽ fail)**

Thêm vào cuối `src/app/system/customer-display/__tests__/display-view.test.ts`:

```ts
describe('buildDisplayView - tiền khách đưa (TRE-479)', () => {
  const cashOrder = {
    slug: 'order-a',
    subtotal: 35000,
    originalSubtotal: 35000,
    orderItems: [],
    voucher: null,
    type: OrderTypeEnum.AT_TABLE,
  } as unknown as IOrder

  const paymentView = (paymentData: Partial<IPaymentData>, apiOrder: IOrder | null = cashOrder) =>
    buildDisplayView({
      ...emptyInput,
      mode: 'payment',
      paymentData: { orderSlug: 'order-a', paymentMethod: PaymentMethod.CASH, ...paymentData } as unknown as IPaymentData,
      apiOrder,
    })

  it('tính tiền thừa từ subtotal của server', () => {
    expect(paymentView({ cashReceived: 50000 }).cash).toEqual({ received: 50000, change: 15000, shortage: 0 })
  })

  it('đưa thiếu thì trả số còn thiếu', () => {
    expect(paymentView({ cashReceived: 20000 }).cash).toEqual({ received: 20000, change: 0, shortage: 15000 })
  })

  it('tính lại theo subtotal mới sau khi áp voucher', () => {
    const discounted = { ...cashOrder, subtotal: 25000 } as IOrder

    expect(paymentView({ cashReceived: 50000 }, discounted).cash?.change).toBe(25000)
  })

  it('không có gì khi chưa nhập', () => {
    expect(paymentView({ cashReceived: null }).cash).toBeNull()
    expect(paymentView({}).cash).toBeNull()
  })

  it('không có gì khi không trả tiền mặt', () => {
    expect(paymentView({ paymentMethod: PaymentMethod.BANK_TRANSFER, cashReceived: 50000 }).cash).toBeNull()
  })

  it('không có gì khi đơn được miễn thu', () => {
    const tiny = { ...cashOrder, subtotal: 1500 } as IOrder

    expect(paymentView({ cashReceived: 50000 }, tiny).cash).toBeNull()
  })

  it('không có gì khi chưa có đơn từ server', () => {
    expect(paymentView({ cashReceived: 50000 }, null).cash).toBeNull()
  })

  it('không rò sang bước khác dù localStorage còn paymentData cũ', () => {
    const view = buildDisplayView({
      ...emptyInput,
      mode: 'none',
      paymentData: { orderSlug: 'order-a', paymentMethod: PaymentMethod.CASH, cashReceived: 50000 } as unknown as IPaymentData,
      apiOrder: cashOrder,
    })

    expect(view.cash).toBeNull()
  })
})
```

- [ ] **Step 2: Chạy test, xác nhận fail**

Run: `npx vitest run src/app/system/customer-display/__tests__/display-view.test.ts`
Expected: FAIL ở các test mới (`view.cash` là `undefined`). Các test cũ vẫn PASS.

- [ ] **Step 3: Thêm import**

Thay dòng 1-5 của `display-view.ts` bằng:

```ts
import {
  calculateCashTender,
  calculateOrderItemDisplay,
  calculatePlacedOrderTotals,
  getCashAmountDue,
  transformOrderItemToOrderDetail,
} from '@/utils'
```

- [ ] **Step 4: Thêm trường vào `ICustomerDisplayView`**

Trong `ICustomerDisplayView`, thêm ngay sau khối `qr: { ... }` và trước `masked: boolean`:

```ts
  /** Tiền khách đưa khi trả tiền mặt ở bước thanh toán, `null` khi không áp dụng (TRE-479). */
  cash: {
    received: number
    change: number
    shortage: number
  } | null
```

- [ ] **Step 5: Tính `cash`**

Ngay sau khối `const grandTotal = ...` (dòng 230-233), thêm:

```ts
  // Dùng `paymentOrder.subtotal`, cùng số với màn thu ngân, không dùng `grandTotal` vì nó rơi về
  // số tính ở client khi chưa có đơn. Chưa có đơn thì thà không hiện còn hơn hiện tiền thừa sai.
  const cashReceived = paymentData?.cashReceived ?? null
  const cashAmountDue = getCashAmountDue(paymentOrder?.subtotal)
  const cash =
    mode === 'payment' &&
    paymentData?.paymentMethod === PaymentMethod.CASH &&
    cashReceived != null &&
    cashAmountDue > 0
      ? (() => {
          const { change, shortage } = calculateCashTender(cashAmountDue, cashReceived)
          return { received: cashReceived, change, shortage }
        })()
      : null
```

- [ ] **Step 6: Trả `cash` trong object kết quả**

Trong `return { ... }` cuối `buildDisplayView`, thêm `cash,` ngay trước `masked,`:

```ts
    qr: {
      code: qrCode,
      awaiting:
        mode === 'payment' &&
        paymentData?.paymentMethod === PaymentMethod.BANK_TRANSFER &&
        !qrCode,
      createdAt: paymentOrder?.createdAt ?? null,
    },
    cash,
    masked,
```

- [ ] **Step 7: Chạy test, xác nhận pass**

Run: `npx vitest run src/app/system/customer-display/__tests__/`
Expected: PASS toàn bộ thư mục, gồm 8 test mới.

- [ ] **Step 8: Commit**

```bash
git add src/app/system/customer-display/display-view.ts src/app/system/customer-display/__tests__/display-view.test.ts
git commit -m "TaskId: TRE-479-FE (1) Derive cash tendered and change for customer display

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>"
```

---

### Task 6: Hiện tiền khách đưa trên màn hình phụ

**Files:**
- Modify: `src/app/system/customer-display/page.tsx`
  - dòng 38: destructure `view`
  - khối tổng tiền, sau dòng `{formatCurrency(money.grandTotal)}` (khoảng dòng 450-457)
- Test: `src/app/system/customer-display/__tests__/page-cash-tendered.test.tsx`

**Interfaces:**
- Consumes (Task 5): `view.cash`. (Task 3): key `paymentMethod.cashReceived`, `paymentMethod.cashChange`, `paymentMethod.cashShortage`.
- Produces: không có

- [ ] **Step 1: Viết test (sẽ fail)**

Tạo `src/app/system/customer-display/__tests__/page-cash-tendered.test.tsx`:

```tsx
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

function seedPayment(paymentMethod: PaymentMethod, cashReceived: number | null) {
  useOrderFlowStore.setState({
    currentStep: OrderFlowStep.PAYMENT,
    paymentData: {
      orderSlug: 'order-x',
      paymentMethod,
      qrCode: '',
      paymentSlug: 'payment-order-x',
      isQrValid: false,
      orderData: order,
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

    expect(screen.getByText('paymentMethod.cashReceived')).toBeInTheDocument()
    expect(screen.getByText(formatCurrency(50000))).toBeInTheDocument()
    expect(screen.getByText('paymentMethod.cashChange')).toBeInTheDocument()
    expect(screen.getByText(formatCurrency(15000))).toBeInTheDocument()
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

    expect(screen.queryByText('paymentMethod.cashReceived')).not.toBeInTheDocument()
  })
})
```

- [ ] **Step 2: Chạy test, xác nhận fail**

Run: `npx vitest run src/app/system/customer-display/__tests__/page-cash-tendered.test.tsx`
Expected: FAIL ở test 1 và 2 (không tìm thấy `paymentMethod.cashReceived` hoặc `paymentMethod.cashShortage`). Test 3 PASS.

- [ ] **Step 3: Lấy `cash` từ view**

Dòng 38 của `page.tsx`:

```tsx
    const { items, customer, money, qr, cash } = view
```

- [ ] **Step 4: Render hai dòng dưới "Tổng thanh toán"**

Tìm đoạn này (file thụt lề 4 dấu cách):

```tsx
                                    <span className="text-4xl portrait:text-5xl font-bold whitespace-nowrap shrink-0 text-primary">
                                        {formatCurrency(money.grandTotal)}
                                    </span>
                                </div>
                            </div>
```

Thay bằng:

```tsx
                                    <span className="text-4xl portrait:text-5xl font-bold whitespace-nowrap shrink-0 text-primary">
                                        {formatCurrency(money.grandTotal)}
                                    </span>
                                </div>
                            </div>

                            {/* Tiền khách đưa (TRE-479). Chỉ có khi trả tiền mặt, lúc đó không có thẻ QR,
                                nên thêm chiều cao ở đây không đẩy ảnh QR xuống dưới sàn 180px đã nói ở trên.
                                Vẫn giữ whitespace-nowrap để số lớn tràn ngang thay vì âm thầm xuống dòng. */}
                            {cash && (
                                <div className="pt-3 space-y-1 border-t border-dashed border-gray-300">
                                    <div className="flex justify-between items-center">
                                        <span className="whitespace-nowrap text-muted-foreground">{t('paymentMethod.cashReceived')}</span>
                                        <span className="font-semibold whitespace-nowrap text-gray-900">{formatCurrency(cash.received)}</span>
                                    </div>
                                    <div className="flex justify-between items-center">
                                        <span className={`text-xl portrait:text-2xl font-bold whitespace-nowrap ${cash.shortage > 0 ? 'text-destructive' : 'text-gray-900'}`}>
                                            {cash.shortage > 0 ? t('paymentMethod.cashShortage') : t('paymentMethod.cashChange')}
                                        </span>
                                        <span className={`text-3xl portrait:text-4xl font-bold whitespace-nowrap shrink-0 ${cash.shortage > 0 ? 'text-destructive' : 'text-primary'}`}>
                                            {formatCurrency(cash.shortage > 0 ? cash.shortage : cash.change)}
                                        </span>
                                    </div>
                                </div>
                            )}
```

- [ ] **Step 5: Chạy test, xác nhận pass**

Run: `npx vitest run src/app/system/customer-display/__tests__/`
Expected: PASS toàn bộ thư mục, gồm 3 test mới.

- [ ] **Step 6: Commit**

```bash
git add src/app/system/customer-display/page.tsx src/app/system/customer-display/__tests__/page-cash-tendered.test.tsx
git commit -m "TaskId: TRE-479-FE (1) Show cash received and change on customer display

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>"
```

---

### Task 7: Kiểm tra toàn bộ và thử tay

**Files:** không sửa code. Nếu thử tay phát hiện lỗi thì sửa ở task tương ứng và thêm test tái hiện trước.

- [ ] **Step 1: Chạy toàn bộ test**

Run: `npm run test`
Expected: PASS toàn bộ, không có test cũ nào đổi kết quả.

- [ ] **Step 2: Build**

Run: `npm run build`
Expected: lint, `tsc -b` và `vite build` đều qua.

- [ ] **Step 3: Thử tay trên dev server**

Run: `npm run dev`, đăng nhập tài khoản thu ngân. Mở `/system/payment?order=<slug>` ở tab 1 và màn hình phụ ở tab 2.

Kiểm tra lần lượt:

1. Chọn "Thanh toán bằng tiền mặt": cột phải hiện khối "Tiền khách đưa", ô nhập được focus sẵn. Màn hẹp (dưới `lg`) thì khối này nằm dưới radio.
2. Bấm từng nút gợi ý: nút được đánh dấu, "Tiền thừa" đúng. Tab 2 hiện "Khách đưa" và "Tiền thừa" khớp.
3. Gõ số nhỏ hơn số cần thu: viền đỏ, "Còn thiếu", nút "Thanh toán" bị khoá, nhấn Enter không có tác dụng.
4. Gõ số dư từ 1.000.000đ: hiện cảnh báo cam, nút vẫn bấm được.
5. Áp một voucher: "Cần thu" giảm, tiền thừa tăng tương ứng, số đã nhập vẫn còn.
6. Đổi sang chuyển khoản rồi quay lại tiền mặt: ô nhập trống, tab 2 không còn hai dòng tiền mặt.
7. Để trống rồi bấm "Thanh toán": thanh toán thành công như trước.
8. Nhập đủ tiền rồi nhấn Enter: thanh toán thành công đúng một lần, chuyển sang trang thành công.
9. Mở đơn đã tạo QR chuyển khoản, đổi sang tiền mặt: cột phải là khối tiền mặt, không phải mã QR.
10. Chuyển giao diện sang dark mode: khối tiền mặt đọc rõ.

- [ ] **Step 4: Báo kết quả**

Liệt kê từng mục ở Step 3 là đạt hay không đạt. Không đạt thì kèm ảnh chụp hoặc mô tả. Không commit ở bước này.
