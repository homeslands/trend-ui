# Thanh toán xu qua QR (TRE-481-FE) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Nhân viên tạo QR xu cho đơn; khách hàng đã đăng nhập quét QR trong app và trả đơn bằng xu của chính mình.

**Architecture:** Mở rộng luồng thanh toán nhân viên sẵn có (`order-flow.store` + `payment-page.tsx`) bằng trường `pointPaymentType` và một hàm thuần quyết định QR nào được hiện. Phía khách thêm nút quét (tái dùng `VoucherQrScannerDialog`) và một trang mới `/point-qr-pay` (xem trước → trả → polling đơn → order-success). API mới đi theo pattern `src/api` → `src/hooks`.

**Tech Stack:** React 18, TypeScript, Vite, TanStack Query v5, Zustand, react-router-dom v6, i18next, Vitest + Testing Library, html5-qrcode (qua dialog có sẵn).

**Spec:** `docs/superpowers/specs/2026-09-18-point-payment-qr-design.md`

## Global Constraints

- Mọi lệnh chạy trong `app/order-ui/` (git root là `/Volumes/Storage/order`).
- HTTP client: `import { http } from '@/utils'` (tức `src/utils/http.ts`). **Không** dùng `http.unified.ts` (không ai dùng; CLAUDE.md ghi sai).
- Polling: 2000 ms. Timeout polling phía khách: 30000 ms.
- Nhận diện QR xu phía client: chuỗi (đã trim) bắt đầu bằng `0002` **và** chứa `ORDER.POINT`.
- Mã lỗi BE: 160206 không tìm thấy QR, 160207 QR đã trả, 160208 QR đã huỷ, 160209 đơn không còn trả được, 160210 thiếu dữ liệu QR, 160211 lỗi tạo QR, 160212 dữ liệu QR không hợp lệ, 160213 QR không khớp đơn, 158205 không đủ số dư (đã map), 123008 đơn đã có thanh toán (đã map).
- Hook gọi API mới phía khách đặt `meta: { ignoreGlobalError: true }` và xử lý lỗi tại trang.
- Test: Vitest, file trong `__tests__/` cạnh file được test (hoặc `src/tests/api/` cho API). Chạy một file: `npx vitest run <path>`.
- Commit message theo repo: `TaskId: TRE-481-FE (<n>) <Mô tả tiếng Anh>` + dòng `Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>`. Spec đã là commit (1); plan bắt đầu từ (2).
- i18n: file JSON có object gốc trùng tên namespace (vd `{"toast": {...}}`); gọi `t('toast.xxx')`.

## File Structure

| File | Trạng thái | Trách nhiệm |
|---|---|---|
| `src/constants/payment.ts` | sửa | Enum `PointPaymentType`, `PointPaymentQrStatus`, hằng mã lỗi và thời gian polling |
| `src/types/point-payment-qr.type.ts` | mới | `IPointPaymentQr`, `IPayPointPaymentQrRequest` |
| `src/types/dish.type.ts` | sửa | `IInitiatePaymentRequest.pointPaymentType?` |
| `src/utils/point-payment-qr.ts` | mới | Hàm thuần: nhận diện QR, trạng thái QR xu của đơn, đọc mã lỗi axios |
| `src/utils/toast.ts` + `src/locales/{vi,en}/toast.json` | sửa | Map 160206–160213, export `getErrorMessageKey` |
| `src/api/point-payment-qr.ts` | mới | `getPointPaymentQr`, `payPointPaymentQr` |
| `src/hooks/use-point-payment-qr.ts` | mới | `useGetPointPaymentQr`, `usePayPointPaymentQr` |
| `src/stores/order-flow.store.ts` | sửa | `pointPaymentType` trong `IPaymentData` |
| `src/components/app/radio/point-payment-type-options.tsx` | mới | 2 nút chọn kiểu trả xu |
| `src/components/app/radio/staff-payment-method-radio-group.tsx` | sửa | Gắn lựa chọn con, truyền `pointPaymentType` |
| `src/components/app/select/staff-payment-method-select.tsx` | sửa | Hiện QR theo `qrVariant` do trang quyết định |
| `src/app/system/payment/staff-qr-display.ts` | mới | Hàm thuần `resolveStaffQrDisplay` |
| `src/app/system/payment/payment-page.tsx` | sửa | Nhánh POINT+qr, polling, khôi phục khi reload |
| `src/app/system/customer-display/display-view.ts` + `page.tsx` | sửa | `qr.kind`, `qr.awaiting` cho QR xu |
| `src/components/app/dialog/voucher-qr-scanner-dialog.tsx` | sửa | Prop `labels` để đổi chữ |
| `src/components/app/button/point-qr-scan-button.tsx` | mới | Nút quét QR xu (header + trang Xu) |
| `src/app/client/point-qr-pay/*` | mới | Trang xem trước/trả + hook polling + component con |
| `src/locales/{vi,en}/point-qr-pay.json`, `src/i18n.ts` | mới/sửa | Namespace `pointQrPay` |
| `src/constants/route.ts`, `src/router/loadable.tsx`, `src/router/index.tsx` | sửa | Route `/point-qr-pay` |

---

### Task 1: Hằng số, type và hàm thuần cho QR xu

**Files:**
- Modify: `src/constants/payment.ts`
- Create: `src/types/point-payment-qr.type.ts`
- Modify: `src/types/index.ts`, `src/types/dish.type.ts:412-418`
- Create: `src/utils/point-payment-qr.ts`
- Modify: `src/utils/index.ts`
- Test: `src/utils/__tests__/point-payment-qr.test.ts`

**Interfaces:**
- Produces:
  - `enum PointPaymentType { SELF = 'self', QR = 'qr' }`
  - `enum PointPaymentQrStatus { INITIATE = 'initiate', CANCELLED = 'cancelled', COMPLETED = 'completed' }`
  - `POINT_QR_ERROR` (object các mã 1602xx), `INSUFFICIENT_BALANCE_ERROR = 158205`, `ORDER_ALREADY_HAS_PAYMENT_ERROR = 123008`, `POINT_QR_ORDER_POLLING_INTERVAL_MS = 2000`, `POINT_QR_ORDER_POLLING_TIMEOUT_MS = 30000`
  - `interface IPointPaymentQr`, `interface IPayPointPaymentQrRequest { qrData: string }`
  - `isPointPaymentQrData(raw: string | null | undefined): boolean`
  - `hasPendingPointQr(order: IOrder | null | undefined): boolean`
  - `isPointQrUsable(order: IOrder | null | undefined): boolean`
  - `getApiErrorCode(error: unknown): number | undefined`
  - `getHttpStatus(error: unknown): number | undefined`

- [ ] **Step 1: Viết test fail**

`src/utils/__tests__/point-payment-qr.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { AxiosError, AxiosHeaders } from 'axios'

import { PaymentMethod, paymentStatus } from '@/constants'
import { IOrder } from '@/types'
import {
  getApiErrorCode,
  getHttpStatus,
  hasPendingPointQr,
  isPointPaymentQrData,
  isPointQrUsable,
} from '../point-payment-qr'

const VALID_QR =
  '00020101021238830011ORDER.POINT0164' +
  'a'.repeat(64) +
  '540544000' +
  '5802VN' +
  '62280110order-abcd0710branch-001' +
  '63049246'

const VIETQR =
  '00020101021238570010A000000727012700069704220113123456789012340208QRIBFTTA53037045405440005802VN6304ABCD'

function orderWith(payment: Partial<IOrder['payment']> | null, subtotal = 44000): IOrder {
  return { slug: 'order-a', subtotal, payment } as unknown as IOrder
}

describe('isPointPaymentQrData', () => {
  it('nhận chuỗi EMVCo của QR xu', () => {
    expect(isPointPaymentQrData(VALID_QR)).toBe(true)
  })

  it('bỏ khoảng trắng hai đầu trước khi kiểm tra', () => {
    expect(isPointPaymentQrData(`  ${VALID_QR}\n`)).toBe(true)
  })

  it('từ chối QR chuyển khoản VietQR', () => {
    expect(isPointPaymentQrData(VIETQR)).toBe(false)
  })

  it('từ chối URL, chuỗi rỗng, null', () => {
    expect(isPointPaymentQrData('https://order.cmsiot.net/menu')).toBe(false)
    expect(isPointPaymentQrData('')).toBe(false)
    expect(isPointPaymentQrData(null)).toBe(false)
    expect(isPointPaymentQrData(undefined)).toBe(false)
  })

  it('từ chối chuỗi có ORDER.POINT nhưng không mở đầu bằng 0002', () => {
    expect(isPointPaymentQrData('hello ORDER.POINT')).toBe(false)
  })
})

describe('hasPendingPointQr / isPointQrUsable', () => {
  const pendingPoint = {
    paymentMethod: PaymentMethod.POINT,
    statusCode: paymentStatus.PENDING,
    qrCode: 'data:image/png;base64,xxx',
    amount: 44000,
  }

  it('POINT + pending + có ảnh → có QR xu đang chờ, còn dùng được khi số tiền khớp', () => {
    const order = orderWith(pendingPoint)
    expect(hasPendingPointQr(order)).toBe(true)
    expect(isPointQrUsable(order)).toBe(true)
  })

  it('số tiền QR lệch tổng đơn (đơn đã bị sửa) → vẫn pending nhưng không dùng được', () => {
    const order = orderWith(pendingPoint, 50000)
    expect(hasPendingPointQr(order)).toBe(true)
    expect(isPointQrUsable(order)).toBe(false)
  })

  it('POINT đã completed (kiểu self hoặc đã có người trả) → không phải QR đang chờ', () => {
    expect(hasPendingPointQr(orderWith({ ...pendingPoint, statusCode: paymentStatus.COMPLETED }))).toBe(false)
  })

  it('không có ảnh QR, khác phương thức, hoặc không có payment → false', () => {
    expect(hasPendingPointQr(orderWith({ ...pendingPoint, qrCode: '  ' }))).toBe(false)
    expect(hasPendingPointQr(orderWith({ ...pendingPoint, paymentMethod: PaymentMethod.BANK_TRANSFER }))).toBe(false)
    expect(hasPendingPointQr(orderWith(null))).toBe(false)
    expect(hasPendingPointQr(undefined)).toBe(false)
  })
})

describe('getApiErrorCode / getHttpStatus', () => {
  function axiosErrorWith(status: number, data: unknown) {
    return new AxiosError('fail', 'ERR_BAD_REQUEST', undefined, undefined, {
      status,
      statusText: '',
      headers: {},
      config: { headers: new AxiosHeaders() },
      data,
    })
  }

  it('đọc statusCode nghiệp vụ và HTTP status từ lỗi axios', () => {
    const error = axiosErrorWith(400, { statusCode: 160207, message: 'paid' })
    expect(getApiErrorCode(error)).toBe(160207)
    expect(getHttpStatus(error)).toBe(400)
  })

  it('lỗi không phải axios → undefined', () => {
    expect(getApiErrorCode(new Error('x'))).toBeUndefined()
    expect(getHttpStatus('x')).toBeUndefined()
  })
})
```

- [ ] **Step 2: Chạy test, xác nhận fail**

Run: `npx vitest run src/utils/__tests__/point-payment-qr.test.ts`
Expected: FAIL — `Failed to resolve import "../point-payment-qr"`.

- [ ] **Step 3: Thêm hằng số vào `src/constants/payment.ts`** (nối sau `enum paymentStatus`)

```ts
/** Chỉ dùng khi `paymentMethod` là POINT. `self`: trừ xu chủ đơn (mặc định BE). `qr`: sinh QR cho bất kỳ khách nào quét trả (TRE-481). */
export enum PointPaymentType {
  SELF = 'self',
  QR = 'qr',
}

export enum PointPaymentQrStatus {
  INITIATE = 'initiate',
  CANCELLED = 'cancelled',
  COMPLETED = 'completed',
}

/** Mã lỗi nghiệp vụ của QR xu (TRE-480-BE). */
export const POINT_QR_ERROR = {
  NOT_FOUND: 160206,
  ALREADY_PAID: 160207,
  CANCELLED: 160208,
  ORDER_NOT_PAYABLE: 160209,
  DATA_REQUIRED: 160210,
  CREATE_FAILED: 160211,
  DATA_INVALID: 160212,
  DATA_MISMATCH: 160213,
} as const

export const INSUFFICIENT_BALANCE_ERROR = 158205
export const ORDER_ALREADY_HAS_PAYMENT_ERROR = 123008

/** Đơn lên PAID qua job queue vài giây sau khi trả, nên phía khách phải poll. */
export const POINT_QR_ORDER_POLLING_INTERVAL_MS = 2000
export const POINT_QR_ORDER_POLLING_TIMEOUT_MS = 30000
```

- [ ] **Step 4: Tạo `src/types/point-payment-qr.type.ts`**

```ts
import { PointPaymentQrStatus } from '@/constants'

/** `PointPaymentQrResponseDto` — result của GET /payment/qr/point và POST /payment/qr/point/pay. */
export interface IPointPaymentQr {
  slug: string
  code: string
  amount: number
  status: PointPaymentQrStatus
  orderSlug: string
  branchName?: string
  paidAt?: string
  createdAt: string
}

export interface IPayPointPaymentQrRequest {
  qrData: string
}
```

Thêm vào cuối `src/types/index.ts`:

```ts
export * from './point-payment-qr.type'
```

Sửa `IInitiatePaymentRequest` trong `src/types/dish.type.ts` (dòng ~412) — thêm trường cuối và import `PointPaymentType` vào dòng import `@/constants` sẵn có của file:

```ts
export interface IInitiatePaymentRequest {
  paymentMethod: string
  orderSlug: string
  transactionId?: string
  membershipCard?: string
  qrToken?: string
  pointPaymentType?: PointPaymentType
}
```

- [ ] **Step 5: Tạo `src/utils/point-payment-qr.ts`**

```ts
import { isAxiosError } from 'axios'

import { PaymentMethod, paymentStatus } from '@/constants'
import { IApiErrorResponse, IOrder } from '@/types'

const POINT_QR_PREFIX = '0002'
const POINT_QR_MARKER = 'ORDER.POINT'

/**
 * Kiểm tra sơ bộ chuỗi quét được có phải QR xu của hệ thống không, để QR ngân hàng hay
 * URL bị từ chối ngay trên màn quét thay vì tốn một request. BE vẫn kiểm tra CRC và đối
 * chiếu DB (160212/160213) — đây không phải chốt bảo mật.
 */
export function isPointPaymentQrData(raw: string | null | undefined): boolean {
  const value = raw?.trim() ?? ''
  return value.startsWith(POINT_QR_PREFIX) && value.includes(POINT_QR_MARKER)
}

/**
 * Đơn đang có QR xu chờ người quét. Kiểu `self` hoàn tất ngay trong một lần gọi nên không
 * bao giờ để lại payment POINT pending — pending + có ảnh QR nghĩa là kiểu `qr`.
 */
export function hasPendingPointQr(order: IOrder | null | undefined): boolean {
  const payment = order?.payment
  return (
    !!payment &&
    payment.paymentMethod === PaymentMethod.POINT &&
    payment.statusCode === paymentStatus.PENDING &&
    !!payment.qrCode?.trim()
  )
}

/** QR xu còn quét được: số xu trong QR vẫn bằng tổng đơn. Đơn bị sửa thì BE đã huỷ QR. */
export function isPointQrUsable(order: IOrder | null | undefined): boolean {
  return hasPendingPointQr(order) && order!.payment.amount === order!.subtotal
}

export function getApiErrorCode(error: unknown): number | undefined {
  if (!isAxiosError(error)) return undefined
  return (error.response?.data as IApiErrorResponse | undefined)?.statusCode
}

export function getHttpStatus(error: unknown): number | undefined {
  return isAxiosError(error) ? error.response?.status : undefined
}
```

Thêm vào `src/utils/index.ts` (cạnh dòng `export * from './voucher-qr'`):

```ts
export * from './point-payment-qr'
```

- [ ] **Step 6: Chạy test, xác nhận pass**

Run: `npx vitest run src/utils/__tests__/point-payment-qr.test.ts`
Expected: PASS (11 test).

- [ ] **Step 7: Commit**

```bash
git add src/constants/payment.ts src/types/point-payment-qr.type.ts src/types/index.ts src/types/dish.type.ts src/utils/point-payment-qr.ts src/utils/index.ts src/utils/__tests__/point-payment-qr.test.ts
git commit -m "$(printf 'TaskId: TRE-481-FE (2) Add point payment QR constants, types and helpers\n\nCo-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>')"
```

---

### Task 2: Map mã lỗi 160206–160213

**Files:**
- Modify: `src/utils/toast.ts` (map `errorCodes`, cạnh dòng `160201: ...` ~350; thêm export mới sau `showErrorToast`)
- Modify: `src/locales/vi/toast.json`, `src/locales/en/toast.json` (cạnh key `qrTokenIsInvalidOrExpired`)
- Test: `src/tests/utils/point-qr-error-codes.test.ts`

**Interfaces:**
- Consumes: `POINT_QR_ERROR` (Task 1)
- Produces: `getErrorMessageKey(code: number | undefined): string | undefined` (export từ `@/utils`)

- [ ] **Step 1: Viết test fail**

`src/tests/utils/point-qr-error-codes.test.ts`:

```ts
import { describe, it, expect } from 'vitest'

import viToast from '@/locales/vi/toast.json'
import enToast from '@/locales/en/toast.json'
import { POINT_QR_ERROR } from '@/constants'
import { getErrorMessageKey } from '@/utils/toast'

describe('mã lỗi QR xu', () => {
  it.each(Object.values(POINT_QR_ERROR))('mã %i có key dịch ở cả vi và en', (code) => {
    const key = getErrorMessageKey(code)
    expect(key).toMatch(/^toast\./)
    const name = key!.replace('toast.', '')
    expect((viToast.toast as Record<string, string>)[name]).toBeTruthy()
    expect((enToast.toast as Record<string, string>)[name]).toBeTruthy()
  })

  it('mã chưa map → undefined', () => {
    expect(getErrorMessageKey(999999)).toBeUndefined()
    expect(getErrorMessageKey(undefined)).toBeUndefined()
  })
})
```

- [ ] **Step 2: Chạy test, xác nhận fail**

Run: `npx vitest run src/tests/utils/point-qr-error-codes.test.ts`
Expected: FAIL — `getErrorMessageKey is not a function` (hoặc không export).

- [ ] **Step 3: Sửa `src/utils/toast.ts`**

Trong object `errorCodes`, ngay sau dòng `160201: 'toast.qrTokenIsInvalidOrExpired',` thêm:

```ts
  160206: 'toast.pointQrNotFound',
  160207: 'toast.pointQrAlreadyPaid',
  160208: 'toast.pointQrCancelled',
  160209: 'toast.pointQrOrderNotPayable',
  160210: 'toast.pointQrDataRequired',
  160211: 'toast.pointQrCreateFailed',
  160212: 'toast.pointQrDataInvalid',
  160213: 'toast.pointQrDataMismatch',
```

Ngay sau hàm `showErrorToast`, thêm:

```ts
/** Key dịch của một mã lỗi nghiệp vụ, cho nơi hiện lỗi ngay trên trang thay vì toast. */
export function getErrorMessageKey(code: number | undefined): string | undefined {
  return code == null ? undefined : errorCodes[code]
}
```

- [ ] **Step 4: Thêm key vào `src/locales/vi/toast.json`** (sau dòng `"qrTokenIsInvalidOrExpired": ...,`)

```json
    "pointQrNotFound": "Không tìm thấy QR thanh toán xu",
    "pointQrAlreadyPaid": "QR này đã được thanh toán",
    "pointQrCancelled": "QR đã bị huỷ, vui lòng nhờ nhân viên tạo QR mới",
    "pointQrOrderNotPayable": "Đơn hàng không còn thanh toán được",
    "pointQrDataRequired": "Thiếu dữ liệu QR",
    "pointQrCreateFailed": "Không tạo được QR thanh toán xu, vui lòng thử lại",
    "pointQrDataInvalid": "QR không hợp lệ",
    "pointQrDataMismatch": "QR không khớp với đơn hàng (đơn có thể đã bị sửa hoặc huỷ)",
```

`src/locales/en/toast.json` (sau dòng `"qrTokenIsInvalidOrExpired": ...,`):

```json
    "pointQrNotFound": "Coin payment QR not found",
    "pointQrAlreadyPaid": "This QR has already been paid",
    "pointQrCancelled": "This QR has been cancelled, please ask staff for a new one",
    "pointQrOrderNotPayable": "This order can no longer be paid",
    "pointQrDataRequired": "QR data is missing",
    "pointQrCreateFailed": "Could not create coin payment QR, please try again",
    "pointQrDataInvalid": "Invalid QR code",
    "pointQrDataMismatch": "QR does not match the order (it may have been edited or cancelled)",
```

- [ ] **Step 5: Chạy test, xác nhận pass**

Run: `npx vitest run src/tests/utils/point-qr-error-codes.test.ts src/tests/utils/show-error-toast.test.ts`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/utils/toast.ts src/locales/vi/toast.json src/locales/en/toast.json src/tests/utils/point-qr-error-codes.test.ts
git commit -m "$(printf 'TaskId: TRE-481-FE (3) Map point payment QR error codes\n\nCo-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>')"
```

---

### Task 3: API và hook QR xu

**Files:**
- Create: `src/api/point-payment-qr.ts`
- Modify: `src/api/index.ts` (thêm export)
- Create: `src/hooks/use-point-payment-qr.ts`
- Modify: `src/hooks/index.ts` (thêm export)
- Modify: `src/constants/query.ts` (thêm `pointPaymentQr`)
- Test: `src/tests/api/point-payment-qr.test.ts`

**Interfaces:**
- Consumes: `IPointPaymentQr`, `IPayPointPaymentQrRequest` (Task 1)
- Produces:
  - `getPointPaymentQr(qrData: string): Promise<IApiResponse<IPointPaymentQr>>`
  - `payPointPaymentQr(body: IPayPointPaymentQrRequest): Promise<IApiResponse<IPointPaymentQr>>`
  - `useGetPointPaymentQr(qrData: string, enabled: boolean)` → `UseQueryResult<IApiResponse<IPointPaymentQr>>`
  - `usePayPointPaymentQr()` → `UseMutationResult<IApiResponse<IPointPaymentQr>, unknown, IPayPointPaymentQrRequest>`
  - `QUERYKEY.pointPaymentQr = ['pointPaymentQr']`

- [ ] **Step 1: Viết test fail**

`src/tests/api/point-payment-qr.test.ts`:

```ts
import { httpMock } from '../__mocks__/httpMock'
import { describe, it, expect, beforeEach, vi, Mock } from 'vitest'

import { http } from '@/utils'
import { getPointPaymentQr, payPointPaymentQr } from '@/api/point-payment-qr'

vi.mock('@/utils', () => ({
  http: httpMock,
}))

describe('Point payment QR API', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('getPointPaymentQr gửi qrData qua query params (axios tự encode)', async () => {
    ;(http.get as Mock).mockResolvedValue({ data: { result: { slug: 'qr-1' } } })

    const result = await getPointPaymentQr('0002 ORDER.POINT&x=1')

    expect(http.get).toHaveBeenCalledWith('/payment/qr/point', {
      params: { qrData: '0002 ORDER.POINT&x=1' },
    })
    expect(result).toEqual({ result: { slug: 'qr-1' } })
  })

  it('payPointPaymentQr POST body { qrData }', async () => {
    ;(http.post as Mock).mockResolvedValue({ data: { result: { orderSlug: 'order-a' } } })

    const result = await payPointPaymentQr({ qrData: 'abc' })

    expect(http.post).toHaveBeenCalledWith('/payment/qr/point/pay', { qrData: 'abc' })
    expect(result).toEqual({ result: { orderSlug: 'order-a' } })
  })
})
```

- [ ] **Step 2: Chạy test, xác nhận fail**

Run: `npx vitest run src/tests/api/point-payment-qr.test.ts`
Expected: FAIL — không resolve được `@/api/point-payment-qr`.

- [ ] **Step 3: Tạo `src/api/point-payment-qr.ts`**

```ts
import { http } from '@/utils'
import { IApiResponse, IPayPointPaymentQrRequest, IPointPaymentQr } from '@/types'

export async function getPointPaymentQr(qrData: string): Promise<IApiResponse<IPointPaymentQr>> {
  const response = await http.get<IApiResponse<IPointPaymentQr>>('/payment/qr/point', {
    params: { qrData },
  })
  return response.data
}

export async function payPointPaymentQr(
  body: IPayPointPaymentQrRequest,
): Promise<IApiResponse<IPointPaymentQr>> {
  const response = await http.post<IApiResponse<IPointPaymentQr>>('/payment/qr/point/pay', body)
  return response.data
}
```

Thêm vào `src/api/index.ts`:

```ts
export * from './point-payment-qr'
```

- [ ] **Step 4: Tạo hook `src/hooks/use-point-payment-qr.ts`**

```ts
import { useMutation, useQuery } from '@tanstack/react-query'

import { getPointPaymentQr, payPointPaymentQr } from '@/api'
import { QUERYKEY } from '@/constants'
import { IPayPointPaymentQrRequest } from '@/types'

/** Lỗi hiện ngay trên trang xem trước (màn lỗi + quét lại), không toast. */
export const useGetPointPaymentQr = (qrData: string, enabled: boolean) => {
  return useQuery({
    queryKey: [...QUERYKEY.pointPaymentQr, qrData],
    queryFn: () => getPointPaymentQr(qrData),
    enabled: enabled && !!qrData,
    retry: false,
    refetchOnWindowFocus: false,
    meta: { ignoreGlobalError: true },
  })
}

export const usePayPointPaymentQr = () => {
  return useMutation({
    mutationFn: (body: IPayPointPaymentQrRequest) => payPointPaymentQr(body),
    meta: { ignoreGlobalError: true },
  })
}
```

Thêm vào `src/hooks/index.ts`:

```ts
export * from './use-point-payment-qr'
```

Thêm vào `QUERYKEY` trong `src/constants/query.ts` (cuối object):

```ts
  pointPaymentQr: ['pointPaymentQr'],
```

- [ ] **Step 5: Chạy test, xác nhận pass**

Run: `npx vitest run src/tests/api/point-payment-qr.test.ts`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/api/point-payment-qr.ts src/api/index.ts src/hooks/use-point-payment-qr.ts src/hooks/index.ts src/constants/query.ts src/tests/api/point-payment-qr.test.ts
git commit -m "$(printf 'TaskId: TRE-481-FE (4) Add point payment QR API and hooks\n\nCo-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>')"
```

---

### Task 4: `pointPaymentType` trong order-flow store

**Files:**
- Modify: `src/stores/order-flow.store.ts` (`IPaymentData` ~58-70, khai báo action ~127, `initializePayment` ~792, `updatePaymentMethod` ~856, `setPaymentMethod` ~1765)
- Test: `src/stores/__tests__/order-flow-point-payment-type.test.ts`

**Interfaces:**
- Consumes: `PointPaymentType` (Task 1)
- Produces:
  - `IPaymentData.pointPaymentType?: PointPaymentType`
  - `updatePaymentMethod(method: PaymentMethod, transactionId?: string, qrToken?: string, pointPaymentType?: PointPaymentType): void` — POINT: dùng giá trị truyền vào, không truyền thì giữ giá trị cũ; khác POINT: xoá về `undefined`.

- [ ] **Step 1: Viết test fail**

`src/stores/__tests__/order-flow-point-payment-type.test.ts`:

```ts
import { describe, it, expect, beforeEach } from 'vitest'

import { useOrderFlowStore } from '@/stores'
import { PaymentMethod, PointPaymentType } from '@/constants'

const store = () => useOrderFlowStore.getState()

describe('order-flow store - kiểu trả xu (TRE-481)', () => {
  beforeEach(() => {
    store().clearAllData()
    store().initializePayment('order-a', PaymentMethod.BANK_TRANSFER)
  })

  it('lưu kiểu QR khi chọn POINT + qr', () => {
    store().updatePaymentMethod(PaymentMethod.POINT, undefined, undefined, PointPaymentType.QR)

    expect(store().paymentData?.paymentMethod).toBe(PaymentMethod.POINT)
    expect(store().paymentData?.pointPaymentType).toBe(PointPaymentType.QR)
  })

  it('giữ kiểu cũ khi cập nhật POINT mà không truyền kiểu (vd đồng bộ phương thức)', () => {
    store().updatePaymentMethod(PaymentMethod.POINT, undefined, undefined, PointPaymentType.QR)
    store().updatePaymentMethod(PaymentMethod.POINT)

    expect(store().paymentData?.pointPaymentType).toBe(PointPaymentType.QR)
  })

  it('đổi sang phương thức khác POINT thì xoá kiểu', () => {
    store().updatePaymentMethod(PaymentMethod.POINT, undefined, undefined, PointPaymentType.QR)
    store().updatePaymentMethod(PaymentMethod.CASH)

    expect(store().paymentData?.pointPaymentType).toBeUndefined()
  })

  it('không xoá qrCode khi đổi phương thức — trang tự quyết định QR nào được hiện', () => {
    store().updateQrCode('qr-image')
    store().updatePaymentMethod(PaymentMethod.POINT, undefined, undefined, PointPaymentType.QR)

    expect(store().paymentData?.qrCode).toBe('qr-image')
  })

  it('khởi tạo lại cùng đơn, cùng POINT thì giữ kiểu; khác đơn thì bỏ', () => {
    store().updatePaymentMethod(PaymentMethod.POINT, undefined, undefined, PointPaymentType.QR)

    store().initializePayment('order-a', PaymentMethod.POINT)
    expect(store().paymentData?.pointPaymentType).toBe(PointPaymentType.QR)

    store().initializePayment('order-b', PaymentMethod.POINT)
    expect(store().paymentData?.pointPaymentType).toBeUndefined()
  })
})
```

- [ ] **Step 2: Chạy test, xác nhận fail**

Run: `npx vitest run src/stores/__tests__/order-flow-point-payment-type.test.ts`
Expected: FAIL — `pointPaymentType` là `undefined` ở test đầu.

- [ ] **Step 3: Sửa store**

a) Import `PointPaymentType` cùng dòng import `PaymentMethod` từ `@/constants`.

b) `IPaymentData` — thêm sau `qrToken?: string`:

```ts
  /** Chỉ có nghĩa khi `paymentMethod` là POINT: `self` trừ xu chủ đơn, `qr` sinh QR cho khách quét (TRE-481). */
  pointPaymentType?: PointPaymentType
```

c) Khai báo action (dòng ~127):

```ts
  updatePaymentMethod: (
    method: PaymentMethod,
    transactionId?: string,
    qrToken?: string,
    pointPaymentType?: PointPaymentType,
  ) => void
```

d) `initializePayment` — trong `newPaymentData`, thêm sau `qrToken: previous?.qrToken,`:

```ts
          // Áp voucher/điểm khởi tạo lại cùng đơn: giữ kiểu trả xu, nếu không thu ngân
          // đang xem QR xu sẽ bị bật về trạng thái "chưa chọn kiểu" (TRE-481).
          pointPaymentType:
            nextPaymentMethod === PaymentMethod.POINT ? previous?.pointPaymentType : undefined,
```

e) `updatePaymentMethod` — đổi chữ ký và thêm trường:

```ts
      updatePaymentMethod: (
        method: PaymentMethod,
        transactionId?: string,
        qrToken?: string,
        pointPaymentType?: PointPaymentType,
      ) => {
        const { paymentData } = get()
        if (!paymentData) return

        set({
          paymentData: {
            ...paymentData,
            paymentMethod: method,
            transactionId,
            qrToken,
            // Không truyền kiểu (vd `useSyncPaymentMethodToStore`) thì giữ kiểu đang chọn.
            pointPaymentType:
              method === PaymentMethod.POINT
                ? (pointPaymentType ?? paymentData.pointPaymentType)
                : undefined,
            // (giữ nguyên comment + dòng cashReceived hiện có)
            cashReceived: method === PaymentMethod.CASH ? (paymentData.cashReceived ?? null) : null,
          },
          lastModified: moment().valueOf(),
        })
      },
```

- [ ] **Step 4: Chạy test mới và toàn bộ test store**

Run: `npx vitest run src/stores/__tests__/`
Expected: PASS toàn bộ (gồm migrate/hydration cũ — trường optional mới không phá bản persist).

- [ ] **Step 5: Commit**

```bash
git add src/stores/order-flow.store.ts src/stores/__tests__/order-flow-point-payment-type.test.ts
git commit -m "$(printf 'TaskId: TRE-481-FE (5) Track point payment type in order flow store\n\nCo-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>')"
```

---

### Task 5: Lựa chọn con "Chủ đơn trả / Tạo QR" trong radio nhân viên

**Files:**
- Create: `src/components/app/radio/point-payment-type-options.tsx`
- Modify: `src/components/app/radio/index.ts*` (thêm export)
- Modify: `src/components/app/radio/staff-payment-method-radio-group.tsx`
- Modify: `src/components/app/select/staff-payment-method-select.tsx` (chữ ký `onSubmit`, prop mới)
- Modify: `src/locales/vi/menu.json`, `src/locales/en/menu.json` (object `paymentMethod`)
- Test: `src/components/app/radio/__tests__/staff-payment-method-radio-group-point.test.tsx`

**Interfaces:**
- Consumes: `PointPaymentType` (Task 1)
- Produces:
  - `PointPaymentTypeOptions({ value?: PointPaymentType; disabled?: boolean; onChange: (type: PointPaymentType) => void })`
  - `StaffPaymentMethodRadioGroup` nhận thêm `pointPaymentType?: PointPaymentType`; `onSubmit?: (method: PaymentMethod, transactionId?: string, qrToken?: string, pointPaymentType?: PointPaymentType) => void`
  - `StaffPaymentMethodSelect` nhận thêm `pointPaymentType?: PointPaymentType` và `qrVariant?: 'bank-transfer' | 'point' | null` (Task 6 dùng), `onSubmit` cùng chữ ký 4 tham số.

- [ ] **Step 1: Viết test fail**

`src/components/app/radio/__tests__/staff-payment-method-radio-group-point.test.tsx`:

```tsx
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { PaymentMethod, PointPaymentType, Role } from '@/constants'
import { useUserStore } from '@/stores'
import { IOrder, IUserInfo } from '@/types'
import StaffPaymentMethodRadioGroup from '../staff-payment-method-radio-group'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}))

vi.mock('@/hooks', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/hooks')>()),
  useGetUserBalance: () => ({ data: { result: { points: 0 } } }),
}))

vi.mock('@/components/app/dialog', () => ({
  ScanRFIDCustomerDialog: ({ isOpen }: { isOpen: boolean }) =>
    isOpen ? <div data-testid="scan-dialog" /> : null,
}))

const order = { slug: 'order-a', subtotal: 44000, owner: { slug: 'owner-a' } } as unknown as IOrder

function renderGroup(props: Partial<Parameters<typeof StaffPaymentMethodRadioGroup>[0]> = {}) {
  const onSubmit = vi.fn()
  render(
    <StaffPaymentMethodRadioGroup
      order={order}
      defaultValue={PaymentMethod.POINT}
      onSubmit={onSubmit}
      {...props}
    />,
  )
  return { onSubmit }
}

describe('StaffPaymentMethodRadioGroup - kiểu trả xu', () => {
  beforeEach(() => {
    useUserStore.setState({ userInfo: { role: { name: Role.STAFF } } as unknown as IUserInfo })
  })

  it('chọn Xu thì hiện 2 lựa chọn con, chưa chọn cái nào', () => {
    renderGroup()

    expect(screen.getByRole('button', { name: 'paymentMethod.pointPaymentTypeSelf' })).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByRole('button', { name: 'paymentMethod.pointPaymentTypeQr' })).toHaveAttribute('aria-pressed', 'false')
  })

  it('chọn "Tạo QR" → onSubmit(POINT, undefined, undefined, qr), không mở dialog quét', async () => {
    const { onSubmit } = renderGroup()

    await userEvent.click(screen.getByRole('button', { name: 'paymentMethod.pointPaymentTypeQr' }))

    expect(onSubmit).toHaveBeenLastCalledWith(PaymentMethod.POINT, undefined, undefined, PointPaymentType.QR)
    expect(screen.queryByTestId('scan-dialog')).not.toBeInTheDocument()
  })

  it('chọn "Chủ đơn trả" khi chưa có thẻ/token → mở dialog quét như cũ', async () => {
    const { onSubmit } = renderGroup()

    await userEvent.click(screen.getByRole('button', { name: 'paymentMethod.pointPaymentTypeSelf' }))

    expect(onSubmit).toHaveBeenLastCalledWith(PaymentMethod.POINT, undefined, undefined, PointPaymentType.SELF)
    expect(screen.getByTestId('scan-dialog')).toBeInTheDocument()
  })

  it('kiểu QR đang chọn thì hiện ghi chú QR, ẩn ghi chú thẻ thành viên', () => {
    renderGroup({ pointPaymentType: PointPaymentType.QR })

    expect(screen.getByRole('button', { name: 'paymentMethod.pointPaymentTypeQr' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText('paymentMethod.pointQrNote')).toBeInTheDocument()
    expect(screen.queryByText('paymentMethod.pointMethodNote')).not.toBeInTheDocument()
  })
})
```

- [ ] **Step 2: Chạy test, xác nhận fail**

Run: `npx vitest run src/components/app/radio/__tests__/staff-payment-method-radio-group-point.test.tsx`
Expected: FAIL — không tìm thấy button `paymentMethod.pointPaymentTypeSelf`.

- [ ] **Step 3: Tạo `src/components/app/radio/point-payment-type-options.tsx`**

```tsx
import { QrCode, UserCheck } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui'
import { PointPaymentType } from '@/constants'

interface PointPaymentTypeOptionsProps {
  value?: PointPaymentType
  disabled?: boolean
  onChange: (type: PointPaymentType) => void
}

/**
 * Hai cách trả bằng xu. Dùng nút bật/tắt thay vì RadioGroup lồng nhau: RadioGroup
 * cha (chọn phương thức) sẽ nuốt phím mũi tên và value của RadioGroup con.
 */
export default function PointPaymentTypeOptions({ value, disabled, onChange }: PointPaymentTypeOptionsProps) {
  const { t } = useTranslation('menu')

  const options = [
    { type: PointPaymentType.SELF, icon: UserCheck, label: t('paymentMethod.pointPaymentTypeSelf') },
    { type: PointPaymentType.QR, icon: QrCode, label: t('paymentMethod.pointPaymentTypeQr') },
  ]

  return (
    <div className="flex flex-wrap gap-2">
      {options.map(({ type, icon: Icon, label }) => (
        <Button
          key={type}
          type="button"
          size="sm"
          variant={value === type ? 'default' : 'outline'}
          aria-pressed={value === type}
          disabled={disabled}
          onClick={() => onChange(type)}
        >
          <Icon className="w-4 h-4" />
          {label}
        </Button>
      ))}
    </div>
  )
}
```

Thêm vào `src/components/app/radio/index.ts` (hoặc `index.tsx` — file đang export `StaffPaymentMethodRadioGroup`):

```ts
export { default as PointPaymentTypeOptions } from './point-payment-type-options'
```

- [ ] **Step 4: Sửa `staff-payment-method-radio-group.tsx`**

a) Import: thêm `PointPaymentType` vào import `@/constants`; thêm `import PointPaymentTypeOptions from './point-payment-type-options'`.

b) Props:

```ts
interface StaffPaymentMethodRadioGroupProps {
  order?: IOrder
  defaultValue: string | null
  disabledMethods?: PaymentMethod[]
  disabledReasons?: Record<PaymentMethod, string>
  onSubmit?: (
    paymentMethod: PaymentMethod,
    transactionId?: string,
    qrToken?: string,
    pointPaymentType?: PointPaymentType,
  ) => void
  initialQrToken?: string
  /** Kiểu trả xu đang chọn, lấy từ store để giữ qua reload. */
  pointPaymentType?: PointPaymentType
}
```

và destructure thêm `pointPaymentType` trong tham số component.

c) Thay `handleQrTokenScanned`, nhánh POINT trong `handlePaymentMethodChange`, và lời gọi `onSubmit` trong `handleUserSelectFromScan`:

```ts
  const handleQrTokenScanned = (qrToken: string) => {
    setScannedQrToken(qrToken)
    setSelectedPaymentMethod(PaymentMethod.POINT)
    setIsPointVerified(false)
    setVerifiedMembershipCardCode('')
    onSubmit?.(PaymentMethod.POINT, undefined, qrToken, PointPaymentType.SELF)
  }

  /** Kiểu `self` cần định danh chủ đơn: dùng token/thẻ đã có, chưa có thì mở dialog quét. */
  const submitSelfPointPayment = () => {
    if (scannedQrToken) {
      onSubmit?.(PaymentMethod.POINT, undefined, scannedQrToken, PointPaymentType.SELF)
    } else if (isPointVerified && verifiedMembershipCardCode) {
      onSubmit?.(PaymentMethod.POINT, verifiedMembershipCardCode, undefined, PointPaymentType.SELF)
    } else {
      onSubmit?.(PaymentMethod.POINT, undefined, undefined, PointPaymentType.SELF)
      setIsScanCardDialogOpen(true)
    }
  }

  const handlePointPaymentTypeChange = (type: PointPaymentType) => {
    if (type === PointPaymentType.QR) {
      onSubmit?.(PaymentMethod.POINT, undefined, undefined, PointPaymentType.QR)
      return
    }
    submitSelfPointPayment()
  }
```

Trong `handlePaymentMethodChange`, thay toàn bộ nhánh `else if (paymentMethod === PaymentMethod.POINT) { ... }` bằng:

```ts
      } else if (paymentMethod === PaymentMethod.POINT) {
        // Chọn Xu chỉ mở 2 lựa chọn con; dialog quét chỉ mở khi chọn "Chủ đơn trả".
        if (pointPaymentType === PointPaymentType.SELF) {
          submitSelfPointPayment()
        } else {
          onSubmit(paymentMethod, undefined, undefined, pointPaymentType)
        }
      } else {
```

Trong `handleUserSelectFromScan`, đổi `onSubmit(PaymentMethod.POINT, cardCode)` thành:

```ts
            onSubmit(PaymentMethod.POINT, cardCode, undefined, PointPaymentType.SELF)
```

d) Trước `return` đầu tiên (nhánh "incompatible voucher" ~dòng 273), khai báo hàm render dùng chung cho **cả 2 nhánh**:

```tsx
  const renderPointDetails = () => (
    <div className="flex flex-col gap-2 ml-6">
      <PointPaymentTypeOptions
        value={pointPaymentType}
        disabled={!isPaymentMethodSupported(PaymentMethod.POINT)}
        onChange={handlePointPaymentTypeChange}
      />
      {pointPaymentType === PointPaymentType.SELF && scannedQrToken && (
        <div className="flex gap-2 items-center">
          <span className="inline-flex gap-1 items-center px-2 py-0.5 text-xs font-medium rounded-full text-emerald-700 bg-emerald-50 border border-emerald-200 dark:text-emerald-300 dark:bg-emerald-900/30 dark:border-emerald-800">
            <CircleDollarSign size={12} />
            {t('paymentMethod.qrTokenReady')}
          </span>
          <Button
            variant="outline"
            onClick={() => {
              setScannedQrToken('')
              setIsScanCardDialogOpen(true)
            }}
          >
            {t('paymentMethod.rescanQr')}
          </Button>
        </div>
      )}
      <p className="text-xs text-orange-600 dark:text-orange-400">
        {pointPaymentType === PointPaymentType.QR
          ? t('paymentMethod.pointQrNote')
          : t('paymentMethod.pointMethodNote')}
      </p>
    </div>
  )
```

Rồi ở **cả hai** chỗ `{selectedPaymentMethod === PaymentMethod.POINT && ( <div className="flex flex-col gap-2 ml-6"> ... </div> )}` (dòng ~414-437 và ~560-583), thay toàn khối bằng:

```tsx
          {selectedPaymentMethod === PaymentMethod.POINT && renderPointDetails()}
```

Kiểm tra sau khi sửa: `grep -n "pointMethodNote" src/components/app/radio/staff-payment-method-radio-group.tsx` chỉ còn **1** dòng (trong `renderPointDetails`).

- [ ] **Step 5: Truyền prop qua `staff-payment-method-select.tsx`**

Import `PointPaymentType` từ `@/constants`; sửa props:

```ts
  onSubmit?: (
    paymentMethod: PaymentMethod,
    transactionId?: string,
    qrToken?: string,
    pointPaymentType?: PointPaymentType,
  ) => void
  initialQrToken?: string
  pointPaymentType?: PointPaymentType
```

destructure `pointPaymentType` và truyền `pointPaymentType={pointPaymentType}` vào `<StaffPaymentMethodRadioGroup ... />`. (Phần hiện QR sửa ở Task 6.)

- [ ] **Step 6: Thêm key vào `menu.json`** — trong object `paymentMethod`, ngay sau dòng `"pointMethodNote": ...,`

vi:

```json
    "pointPaymentTypeSelf": "Chủ đơn trả",
    "pointPaymentTypeQr": "Tạo QR cho khách quét",
    "pointQrNote": "Khách bất kỳ quét QR bằng app Order để trả bằng xu của mình",
    "createPointQr": "Tạo QR",
    "pointQrTotal": "Số xu cần trả: ",
    "scanToPayWithCoin": "Quét bằng app để trả xu",
```

en:

```json
    "pointPaymentTypeSelf": "Order owner pays",
    "pointPaymentTypeQr": "Create QR for customer to scan",
    "pointQrNote": "Any customer can scan this QR in the Order app to pay with their own coins",
    "createPointQr": "Create QR",
    "pointQrTotal": "Coins to pay: ",
    "scanToPayWithCoin": "Scan with the app to pay with coins",
```

- [ ] **Step 7: Chạy test**

Run: `npx vitest run src/components/app/radio/__tests__/staff-payment-method-radio-group-point.test.tsx`
Expected: PASS (4 test).

Run: `npx tsc -b --noEmit` — Expected: lỗi duy nhất (nếu có) ở `payment-page.tsx` do `handleSelectPaymentMethod` chưa nhận tham số thứ 4 là **chấp nhận được** chỉ khi TS không báo (hàm 3 tham số vẫn gán được cho kiểu 4 tham số). Không được có lỗi khác.

- [ ] **Step 8: Commit**

```bash
git add src/components/app/radio src/components/app/select/staff-payment-method-select.tsx src/locales/vi/menu.json src/locales/en/menu.json
git commit -m "$(printf 'TaskId: TRE-481-FE (6) Add self/QR point payment type options for staff\n\nCo-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>')"
```

---

### Task 6: Quyết định QR nào hiện trên trang nhân viên

**Files:**
- Create: `src/app/system/payment/staff-qr-display.ts`
- Modify: `src/components/app/select/staff-payment-method-select.tsx:75-93`
- Test: `src/app/system/payment/__tests__/staff-qr-display.test.ts`

**Interfaces:**
- Consumes: `hasPendingPointQr` (Task 1), `PointPaymentType` (Task 1)
- Produces:
  - `type StaffQrVariant = 'bank-transfer' | 'point'`
  - `resolveStaffQrDisplay(input: { order: IOrder | null | undefined; paymentMethod: PaymentMethod | undefined; pointPaymentType: PointPaymentType | undefined; storeQrCode: string | undefined }): { qrCode: string; variant: StaffQrVariant | null }`

- [ ] **Step 1: Viết test fail**

`src/app/system/payment/__tests__/staff-qr-display.test.ts`:

```ts
import { describe, it, expect } from 'vitest'

import { PaymentMethod, paymentStatus, PointPaymentType } from '@/constants'
import { IOrder } from '@/types'
import { resolveStaffQrDisplay } from '../staff-qr-display'

const NONE = { qrCode: '', variant: null }

function order(payment: Record<string, unknown> | null, subtotal = 44000): IOrder {
  return { slug: 'order-a', subtotal, payment } as unknown as IOrder
}

const bankPayment = {
  paymentMethod: PaymentMethod.BANK_TRANSFER,
  statusCode: paymentStatus.PENDING,
  qrCode: 'bank-qr',
  amount: 44000,
}
const pointPayment = { ...bankPayment, paymentMethod: PaymentMethod.POINT, qrCode: 'point-qr' }

describe('resolveStaffQrDisplay', () => {
  it('chuyển khoản đang chọn + payment chuyển khoản → QR ngân hàng', () => {
    expect(
      resolveStaffQrDisplay({ order: order(bankPayment), paymentMethod: PaymentMethod.BANK_TRANSFER, pointPaymentType: undefined, storeQrCode: '' }),
    ).toEqual({ qrCode: 'bank-qr', variant: 'bank-transfer' })
  })

  it('POINT + qr + payment POINT đang chờ → QR xu', () => {
    expect(
      resolveStaffQrDisplay({ order: order(pointPayment), paymentMethod: PaymentMethod.POINT, pointPaymentType: PointPaymentType.QR, storeQrCode: '' }),
    ).toEqual({ qrCode: 'point-qr', variant: 'point' })
  })

  it('không bao giờ hiện QR xu dưới nhãn chuyển khoản (và ngược lại)', () => {
    expect(
      resolveStaffQrDisplay({ order: order(pointPayment), paymentMethod: PaymentMethod.BANK_TRANSFER, pointPaymentType: undefined, storeQrCode: 'point-qr' }),
    ).toEqual(NONE)
    expect(
      resolveStaffQrDisplay({ order: order(bankPayment), paymentMethod: PaymentMethod.POINT, pointPaymentType: PointPaymentType.QR, storeQrCode: 'bank-qr' }),
    ).toEqual(NONE)
  })

  it('POINT kiểu self hoặc chưa chọn kiểu → không hiện QR', () => {
    for (const type of [PointPaymentType.SELF, undefined]) {
      expect(
        resolveStaffQrDisplay({ order: order(pointPayment), paymentMethod: PaymentMethod.POINT, pointPaymentType: type, storeQrCode: '' }),
      ).toEqual(NONE)
    }
  })

  it('số tiền lệch tổng đơn (đơn đã sửa) → ẩn QR', () => {
    expect(
      resolveStaffQrDisplay({ order: order(pointPayment, 50000), paymentMethod: PaymentMethod.POINT, pointPaymentType: PointPaymentType.QR, storeQrCode: '' }),
    ).toEqual(NONE)
  })

  it('API chưa trả ảnh thì dùng ảnh trong store', () => {
    expect(
      resolveStaffQrDisplay({ order: order({ ...bankPayment, qrCode: '' }), paymentMethod: PaymentMethod.BANK_TRANSFER, pointPaymentType: undefined, storeQrCode: 'store-qr' }),
    ).toEqual({ qrCode: 'store-qr', variant: 'bank-transfer' })
  })

  it('không có đơn hoặc payment → không hiện', () => {
    expect(resolveStaffQrDisplay({ order: undefined, paymentMethod: PaymentMethod.BANK_TRANSFER, pointPaymentType: undefined, storeQrCode: 'x' })).toEqual(NONE)
    expect(resolveStaffQrDisplay({ order: order(null), paymentMethod: PaymentMethod.BANK_TRANSFER, pointPaymentType: undefined, storeQrCode: 'x' })).toEqual(NONE)
  })
})
```

- [ ] **Step 2: Chạy test, xác nhận fail**

Run: `npx vitest run src/app/system/payment/__tests__/staff-qr-display.test.ts`
Expected: FAIL — không resolve `../staff-qr-display`.

- [ ] **Step 3: Tạo `src/app/system/payment/staff-qr-display.ts`**

```ts
import { PaymentMethod, PointPaymentType } from '@/constants'
import { IOrder } from '@/types'
import { hasPendingPointQr } from '@/utils'

export type StaffQrVariant = 'bank-transfer' | 'point'

export interface StaffQrDisplay {
  qrCode: string
  variant: StaffQrVariant | null
}

interface ResolveStaffQrDisplayInput {
  order: IOrder | null | undefined
  paymentMethod: PaymentMethod | undefined
  pointPaymentType: PointPaymentType | undefined
  storeQrCode: string | undefined
}

const NONE: StaffQrDisplay = { qrCode: '', variant: null }

/**
 * QR nào được bày cho thu ngân. Ảnh QR nằm chung một chỗ (`payment.qrCode` / store) cho
 * cả chuyển khoản lẫn xu, nên phải khớp CẢ phương thức đang chọn LẪN phương thức của
 * payment trên server — nếu không, thu ngân vừa đổi từ "QR xu" sang "Chuyển khoản" sẽ
 * thấy ảnh QR xu dưới nhãn chuyển khoản và đưa khách quét nhầm (TRE-481).
 */
export function resolveStaffQrDisplay({
  order,
  paymentMethod,
  pointPaymentType,
  storeQrCode,
}: ResolveStaffQrDisplayInput): StaffQrDisplay {
  const payment = order?.payment
  if (!order || !payment) return NONE

  const qrCode = payment.qrCode?.trim() || storeQrCode?.trim() || ''
  // Đơn bị sửa sau khi dựng mã: mã cũ mang số tiền cũ, BE đã huỷ nó.
  if (!qrCode || payment.amount !== order.subtotal) return NONE

  if (
    paymentMethod === PaymentMethod.BANK_TRANSFER &&
    payment.paymentMethod === PaymentMethod.BANK_TRANSFER
  ) {
    return { qrCode, variant: 'bank-transfer' }
  }

  if (
    paymentMethod === PaymentMethod.POINT &&
    pointPaymentType === PointPaymentType.QR &&
    hasPendingPointQr(order)
  ) {
    return { qrCode, variant: 'point' }
  }

  return NONE
}
```

- [ ] **Step 4: Sửa phần hiện QR trong `staff-payment-method-select.tsx`**

Thêm prop (và destructure):

```ts
  /** Loại QR trang đã quyết định hiện (`resolveStaffQrDisplay`). `null` = không hiện. */
  qrVariant?: 'bank-transfer' | 'point' | null
```

Đổi `const hasSideColumn = !!sidePanel || !!qrCode` thành:

```ts
  const showQr = !!qrCode && !!qrVariant
  const hasSideColumn = !!sidePanel || showQr
```

Thay khối `qrCode && paymentMethod[0] === PaymentMethod.BANK_TRANSFER && ( ... )` bằng:

```tsx
          showQr && (
            <div className="col-span-1 pb-4">
              <div className="flex flex-col justify-center items-center">
                <img src={qrCode} alt="QR Code" className="w-2/5" />
                <div className="flex flex-col gap-2 justify-center items-center">
                  <div className="text-sm">
                    {qrVariant === 'point' ? t('paymentMethod.pointQrTotal') : t('paymentMethod.total')}
                    <span className="text-lg font-bold">
                      {qrVariant === 'point' ? formatCurrency(total || 0, '') : formatCurrency(total || 0)}
                    </span>
                  </div>
                  <div className="flex gap-1 items-center px-4 text-xs text-muted-foreground">
                    <CircleAlert size={12} className="text-blue-500" />
                    {qrVariant === 'point' ? t('paymentMethod.pointQrNote') : t('paymentMethod.paymentNote')}
                  </div>
                </div>
              </div>
            </div>
          )
```

Nếu sau khi sửa `PaymentMethod` không còn được dùng trong file, xoá import để ESLint không báo.

- [ ] **Step 5: Chạy test**

Run: `npx vitest run src/app/system/payment/__tests__/staff-qr-display.test.ts`
Expected: PASS (7 test).

- [ ] **Step 6: Commit**

```bash
git add src/app/system/payment/staff-qr-display.ts src/app/system/payment/__tests__/staff-qr-display.test.ts src/components/app/select/staff-payment-method-select.tsx
git commit -m "$(printf 'TaskId: TRE-481-FE (7) Resolve which payment QR the staff page shows\n\nCo-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>')"
```

---

### Task 7: Nối luồng QR xu vào trang thanh toán nhân viên

**Files:**
- Modify: `src/app/system/payment/payment-page.tsx`

**Interfaces:**
- Consumes: `resolveStaffQrDisplay` (Task 6), `hasPendingPointQr`, `isPointQrUsable`, `getApiErrorCode` (Task 1), `POINT_QR_ERROR`, `ORDER_ALREADY_HAS_PAYMENT_ERROR`, `PointPaymentType` (Task 1), store `updatePaymentMethod` 4 tham số (Task 4), `StaffPaymentMethodSelect` props `pointPaymentType`, `qrVariant` (Task 5, 6).
- Produces: không có API mới; hành vi trang.

Trang dài 1060 dòng và phụ thuộc nhiều hook nên không viết test render toàn trang; logic quyết định đã được test ở Task 4 và 6. Task này chỉ nối dây, kiểm bằng `tsc`, lint, toàn bộ test hiện có và chạy tay ở Task 11.

- [ ] **Step 1: Import**

- Thêm `PointPaymentType, POINT_QR_ERROR, ORDER_ALREADY_HAS_PAYMENT_ERROR` vào import `@/constants`.
- Thêm `getApiErrorCode, isPointQrUsable` vào import `@/utils`.
- Thêm `import { resolveStaffQrDisplay } from './staff-qr-display'`.

- [ ] **Step 2: Suy ra kiểu trả xu và QR hiển thị** — ngay sau dòng `const paymentSlug = orderData?.payment?.slug || ''` (~189):

```ts
  const pointPaymentType = paymentData?.pointPaymentType
  const isPointQrMode =
    paymentMethod === PaymentMethod.POINT && pointPaymentType === PointPaymentType.QR

  const qrDisplay = resolveStaffQrDisplay({
    order: orderData,
    paymentMethod: paymentMethod as PaymentMethod,
    pointPaymentType,
    storeQrCode: paymentData?.qrCode,
  })

  // Mở lại đơn đang có QR xu chờ quét (reload, quay lại từ danh sách): chọn lại POINT + qr
  // đúng MỘT lần cho mỗi đơn, để thu ngân thấy lại QR cũ thay vì bấm tạo QR mới (BE sẽ trả
  // 123008). Chỉ một lần để không giành quyền chọn của thu ngân sau đó (TRE-481).
  const restoredPointQrSlugRef = useRef<string>('')
  useEffect(() => {
    if (!slug || restoredPointQrSlugRef.current === slug) return
    if (paymentData?.orderSlug !== slug) return
    if (!isPointQrUsable(orderData)) return

    restoredPointQrSlugRef.current = slug
    if (!isPointQrMode) {
      updatePaymentMethod(PaymentMethod.POINT, undefined, undefined, PointPaymentType.QR)
    }
  }, [slug, orderData, paymentData?.orderSlug, isPointQrMode, updatePaymentMethod])
```

- [ ] **Step 3: `isPointReady`** — thay khối hiện tại (~135-137):

```ts
  const isPointReady =
    paymentMethod !== PaymentMethod.POINT ||
    paymentData?.pointPaymentType === PointPaymentType.QR ||
    (paymentData?.pointPaymentType === PointPaymentType.SELF &&
      !!(paymentData?.qrToken || paymentData?.transactionId))
```

- [ ] **Step 4: Polling** — trong `useEffect` "Start polling when QR code exists..." (~283), chèn **đầu thân effect**:

```ts
    // Đơn có payment POINT mà chưa PAID: hoặc QR xu đang chờ người quét, hoặc khách vừa trả
    // và đơn đang chờ job chuyển sang PAID. Poll bất kể thu ngân đang chọn gì — kể cả khi
    // họ vừa bấm đổi sang tiền mặt đúng lúc khách trả (TC12) (TRE-481).
    if (
      !isExpired &&
      orderData?.payment?.paymentMethod === PaymentMethod.POINT &&
      orderData.status !== OrderStatus.PAID
    ) {
      setIsPolling(true)
      return
    }
```

Deps của effect giữ nguyên (`orderData`, `isExpired` đã có).

- [ ] **Step 5: Xử lý lỗi initiate dùng chung** — ngay trước `const handleConfirmPayment = () => {`:

```ts
  const handleInitiateError = (error: unknown) => {
    const code = getApiErrorCode(error)
    // Đơn đã có QR (xu hoặc chuyển khoản) từ trước: tải lại để hiện đúng QR đó.
    if (code === ORDER_ALREADY_HAS_PAYMENT_ERROR) {
      refetchOrder()
    }
    // Khách đã quét trả QR xu ngay trước khi thu ngân đổi phương thức: giữ khoản xu,
    // chờ đơn lên PAID (TC12).
    if (code === POINT_QR_ERROR.ALREADY_PAID) {
      refetchOrder()
      setIsPolling(true)
    }
    setIsLoading(false)
  }
```

Trong `handleConfirmPayment`, đổi **mọi** `onError: () => { setIsLoading(false) }` của 4 nhánh BANK_TRANSFER / CASH / CREDIT_CARD / POINT thành `onError: handleInitiateError`.

- [ ] **Step 6: Nhánh POINT + qr** — trong `handleConfirmPayment`, thay `} else if (paymentMethod === PaymentMethod.POINT) {` bằng:

```ts
    } else if (paymentMethod === PaymentMethod.POINT && paymentData?.pointPaymentType === PointPaymentType.QR) {
      initiatePayment(
        { orderSlug: slug, paymentMethod, pointPaymentType: PointPaymentType.QR },
        {
          onSuccess: (data) => {
            if (data.result.qrCode && data.result.qrCode.trim() !== '') {
              updateQrCode(data.result.qrCode)
              qrCodeSetRef.current = true
            }
            // Chưa ai trả: đơn vẫn pending tới khi khách quét, nên chỉ hiện QR và poll.
            refetchOrder()
            setIsPolling(true)
            setIsLoading(false)
          },
          onError: handleInitiateError,
        },
      )
    } else if (paymentMethod === PaymentMethod.POINT) {
```

và trong nhánh POINT cũ (self) thêm `pointPaymentType: PointPaymentType.SELF` vào object request:

```ts
        {
          orderSlug: slug,
          paymentMethod,
          membershipCard: paymentData?.qrToken ? undefined : paymentData?.transactionId,
          qrToken: paymentData?.qrToken || undefined,
          pointPaymentType: PointPaymentType.SELF,
        },
```

- [ ] **Step 7: `handleSelectPaymentMethod` nhận kiểu trả xu**

Đổi chữ ký thành `(selectedPaymentMethod: PaymentMethod, transactionId?: string, qrToken?: string, pointPaymentType?: PointPaymentType)` và **cả hai** lời gọi `updatePaymentMethod(selectedPaymentMethod, transactionId, qrToken)` trong hàm thành `updatePaymentMethod(selectedPaymentMethod, transactionId, qrToken, pointPaymentType)`.

- [ ] **Step 8: Render**

a) `<StaffPaymentMethodSelect ...>` (~944): đổi `qrCode={hasValidPaymentAndQr ? qrCode : ''}` thành

```tsx
              qrCode={qrDisplay.qrCode}
              qrVariant={qrDisplay.variant}
              pointPaymentType={paymentData?.pointPaymentType}
```

b) Khối nút (~998): đổi điều kiện `{hasValidPaymentAndQr && paymentMethod === PaymentMethod.BANK_TRANSFER ? (` thành `{qrDisplay.variant ? (`, và bọc 2 nút chỉ dành cho chuyển khoản (xuất phiếu thanh toán, in QR tự động) trong `qrDisplay.variant === 'bank-transfer'`:

```tsx
                {qrDisplay.variant ? (
                  <>
                    <DownloadQrCode qrCode={qrDisplay.qrCode} slug={slug} />
                    {qrDisplay.variant === 'bank-transfer' && (
                      <>
                        {/* giữ nguyên 2 Button exportPayment và autoPrintQRPayment hiện có */}
                      </>
                    )}
                  </>
                ) : (
```

c) Nút xác nhận: nhãn theo chế độ

```tsx
                    {isPendingInitiatePayment && <ButtonLoading />}
                    {isPointQrMode ? t('paymentMethod.createPointQr') : t('paymentMethod.confirmPayment')}
```

d) Giữ nguyên `hasValidPaymentAndQr` (vẫn dùng cho polling của chuyển khoản/tiền mặt/thẻ).

- [ ] **Step 9: Kiểm tra tĩnh + test hiện có**

Run: `npx tsc -b --noEmit && npm run lint`
Expected: không lỗi.

Run: `npx vitest run src/app/system/payment src/stores src/components/app/radio`
Expected: PASS toàn bộ.

- [ ] **Step 10: Commit**

```bash
git add src/app/system/payment/payment-page.tsx
git commit -m "$(printf 'TaskId: TRE-481-FE (8) Wire point payment QR flow into staff payment page\n\nCo-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>')"
```

---

### Task 8: Màn hình phụ của khách hiểu QR xu

**Files:**
- Modify: `src/app/system/customer-display/display-view.ts:56-60` (type), `:378-384` (giá trị)
- Modify: `src/app/system/customer-display/page.tsx:~380` (tiêu đề thẻ QR)
- Test: `src/app/system/customer-display/__tests__/display-view.test.ts` (thêm `describe`)

**Interfaces:**
- Consumes: `IPaymentData.pointPaymentType` (Task 4), `PointPaymentType` (Task 1)
- Produces: `view.qr.kind: 'bank-transfer' | 'point'`; `view.qr.awaiting` đúng cả cho POINT + qr.

- [ ] **Step 1: Viết test fail** — nối vào cuối `display-view.test.ts` (thêm `PointPaymentType` vào import `@/constants`):

```ts
describe('buildDisplayView - QR xu (TRE-481)', () => {
  const pointOrder = {
    slug: 'order-a',
    subtotal: 44000,
    originalSubtotal: 44000,
    orderItems: [],
    voucher: null,
    type: OrderTypeEnum.AT_TABLE,
    payment: { amount: 44000, qrCode: 'point-qr', paymentMethod: PaymentMethod.POINT },
  } as unknown as IOrder

  function paymentView(pointPaymentType: PointPaymentType | undefined, order: IOrder | null) {
    return buildDisplayView({
      ...emptyInput,
      mode: 'payment',
      paymentData: {
        orderSlug: 'order-a',
        paymentMethod: PaymentMethod.POINT,
        pointPaymentType,
        qrCode: '',
        orderData: order ?? undefined,
      } as unknown as IPaymentData,
      apiOrder: order,
    })
  }

  it('hiện QR xu và đánh dấu loại point', () => {
    const view = paymentView(PointPaymentType.QR, pointOrder)
    expect(view.qr.code).toBe('point-qr')
    expect(view.qr.kind).toBe('point')
  })

  it('POINT + qr chưa có mã → đang chờ tạo mã', () => {
    const view = paymentView(PointPaymentType.QR, { ...pointOrder, payment: undefined } as unknown as IOrder)
    expect(view.qr.code).toBe('')
    expect(view.qr.awaiting).toBe(true)
  })

  it('POINT kiểu self không bao giờ ở trạng thái chờ mã', () => {
    const view = paymentView(PointPaymentType.SELF, { ...pointOrder, payment: undefined } as unknown as IOrder)
    expect(view.qr.awaiting).toBe(false)
  })
})
```

- [ ] **Step 2: Chạy test, xác nhận fail**

Run: `npx vitest run src/app/system/customer-display/__tests__/display-view.test.ts`
Expected: FAIL — `view.qr.kind` là `undefined`, và test "đang chờ tạo mã" nhận `false`.

- [ ] **Step 3: Sửa `display-view.ts`**

Import: `import { PaymentMethod, PointPaymentType, VOUCHER_TYPE } from '@/constants'`.

Type (dòng ~56):

```ts
  qr: {
    code: string
    /** Loại mã đang bày: quyết định tiêu đề thẻ QR trên màn khách. */
    kind: 'bank-transfer' | 'point'
    awaiting: boolean
    createdAt: string | null
  }
```

Giá trị (dòng ~378), thay khối `qr: { ... }`:

```ts
    qr: {
      code: qrCode,
      kind: paymentData?.paymentMethod === PaymentMethod.POINT ? 'point' : 'bank-transfer',
      awaiting:
        mode === 'payment' &&
        (paymentData?.paymentMethod === PaymentMethod.BANK_TRANSFER ||
          (paymentData?.paymentMethod === PaymentMethod.POINT &&
            paymentData?.pointPaymentType === PointPaymentType.QR)) &&
        !qrCode,
      createdAt: paymentOrder?.createdAt ?? null,
    },
```

- [ ] **Step 4: Tiêu đề thẻ QR trong `customer-display/page.tsx`** (dòng `{t("paymentMethod.scanToPay")}`):

```tsx
<h3 className="text-2xl font-bold text-primary">
  {qr.kind === 'point' ? t('paymentMethod.scanToPayWithCoin') : t('paymentMethod.scanToPay')}
</h3>
```

Nếu có test/fixture khác dựng object `qr` bằng tay (vd `use-display-view.test.tsx`), thêm `kind: 'bank-transfer'` cho khớp type — kiểm bằng `npx tsc -b --noEmit`.

- [ ] **Step 5: Chạy test**

Run: `npx vitest run src/app/system/customer-display`
Expected: PASS toàn bộ.

- [ ] **Step 6: Commit**

```bash
git add src/app/system/customer-display
git commit -m "$(printf 'TaskId: TRE-481-FE (9) Show point payment QR on customer display\n\nCo-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>')"
```

---

### Task 9: Trang khách `/point-qr-pay`

**Files:**
- Create: `src/locales/vi/point-qr-pay.json`, `src/locales/en/point-qr-pay.json`
- Modify: `src/i18n.ts` (import + `resources.en/vi` + mảng `ns`)
- Create: `src/app/client/point-qr-pay/use-point-qr-order-polling.ts`
- Create: `src/app/client/point-qr-pay/components/point-qr-preview-card.tsx`
- Create: `src/app/client/point-qr-pay/components/point-qr-error-state.tsx`
- Create: `src/app/client/point-qr-pay/components/point-qr-status-state.tsx`
- Create: `src/app/client/point-qr-pay/components/index.ts`
- Create: `src/app/client/point-qr-pay/page.tsx`
- Modify: `src/constants/route.ts`, `src/router/loadable.tsx`, `src/router/index.tsx`
- Test: `src/app/client/point-qr-pay/__tests__/page.test.tsx`

**Interfaces:**
- Consumes: `useGetPointPaymentQr`, `usePayPointPaymentQr` (Task 3), `useGetUserBalance` (có sẵn, `['userBalance', slug]`), `getOrderBySlug` (có sẵn), `getApiErrorCode`, `getHttpStatus` (Task 1), `getErrorMessageKey` (Task 2), `PointPaymentQrStatus`, `INSUFFICIENT_BALANCE_ERROR`, `POINT_QR_ORDER_POLLING_*` (Task 1).
- Produces:
  - `ROUTE.CLIENT_POINT_QR_PAY = '/point-qr-pay'`
  - `usePointQrOrderPolling(orderSlug: string, enabled: boolean): { outcome: 'waiting' | 'paid' | 'unconfirmed' }`
  - default export `PointQrPayPage`

- [ ] **Step 1: Viết test fail**

`src/app/client/point-qr-pay/__tests__/page.test.tsx`:

```tsx
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { AxiosError, AxiosHeaders } from 'axios'

import { PointPaymentQrStatus, Role, ROUTE } from '@/constants'
import { useUserStore } from '@/stores'
import { IUserInfo } from '@/types'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}))

const previewState = vi.hoisted(() => ({ current: {} as Record<string, unknown> }))
const payMock = vi.hoisted(() => ({ mutate: vi.fn(), isPending: false }))
const refetchBalance = vi.hoisted(() => vi.fn())
const pollingState = vi.hoisted(() => ({ outcome: 'waiting' as 'waiting' | 'paid' | 'unconfirmed' }))

vi.mock('@/hooks', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/hooks')>()),
  useGetPointPaymentQr: () => previewState.current,
  usePayPointPaymentQr: () => payMock,
  useGetUserBalance: () => ({ data: { result: { points: 100000 } }, refetch: refetchBalance }),
}))

vi.mock('../use-point-qr-order-polling', () => ({
  usePointQrOrderPolling: () => ({ outcome: pollingState.outcome }),
}))

const { default: PointQrPayPage } = await import('../page')

const QR = {
  slug: 'qr-1',
  code: 'c',
  amount: 44000,
  status: PointPaymentQrStatus.INITIATE,
  orderSlug: 'order-a',
  branchName: 'Chi nhánh 1',
  createdAt: '2026-09-18T00:00:00Z',
}

function axiosError(statusCode: number) {
  return new AxiosError('fail', 'ERR_BAD_REQUEST', undefined, undefined, {
    status: 400,
    statusText: '',
    headers: {},
    config: { headers: new AxiosHeaders() },
    data: { statusCode },
  })
}

function renderPage(search = '?qrData=0002ORDER.POINT') {
  const client = new QueryClient()
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[`/point-qr-pay${search}`]}>
        <Routes>
          <Route path="/point-qr-pay" element={<PointQrPayPage />} />
          <Route path={ROUTE.CLIENT_PROFILE_COIN} element={<div>coin-page</div>} />
          <Route path={`${ROUTE.CLIENT_ORDER_SUCCESS}/:slug`} element={<div>order-success</div>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('PointQrPayPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    payMock.isPending = false
    pollingState.outcome = 'waiting'
    previewState.current = { data: { result: QR }, isPending: false, isError: false, error: null }
    useUserStore.setState({ userInfo: { slug: 'user-b', role: { name: Role.CUSTOMER } } as unknown as IUserInfo })
  })

  it('hiện số xu, mã đơn, chi nhánh và số dư sau khi trả', () => {
    renderPage()

    expect(screen.getByTestId('point-qr-amount')).toHaveTextContent('44,000')
    expect(screen.getByText('order-a')).toBeInTheDocument()
    expect(screen.getByText('Chi nhánh 1')).toBeInTheDocument()
    expect(screen.getByTestId('point-qr-remaining')).toHaveTextContent('56,000')
  })

  it('thiếu qrData → về trang Xu', () => {
    renderPage('')
    expect(screen.getByText('coin-page')).toBeInTheDocument()
  })

  it('tài khoản nhân viên → màn chỉ dành cho khách, không có nút trả', () => {
    useUserStore.setState({ userInfo: { slug: 'staff', role: { name: Role.STAFF } } as unknown as IUserInfo })
    renderPage()

    expect(screen.getByText('pointQrPay.customerOnly')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'pointQrPay.confirmPay' })).not.toBeInTheDocument()
  })

  it.each([
    [PointPaymentQrStatus.COMPLETED, 'pointQrPay.statusCompleted'],
    [PointPaymentQrStatus.CANCELLED, 'pointQrPay.statusCancelled'],
  ])('QR ở trạng thái %s → ẩn nút trả', (status, message) => {
    previewState.current = { data: { result: { ...QR, status } }, isPending: false, isError: false, error: null }
    renderPage()

    expect(screen.getByText(message)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'pointQrPay.confirmPay' })).not.toBeInTheDocument()
  })

  it('bấm trả → gọi pay với qrData, thành công thì sang màn đang xác nhận', async () => {
    payMock.mutate.mockImplementation((_body, { onSuccess }) => onSuccess({ result: QR }))
    renderPage()

    await userEvent.click(screen.getByRole('button', { name: 'pointQrPay.confirmPay' }))

    expect(payMock.mutate).toHaveBeenCalledWith({ qrData: '0002ORDER.POINT' }, expect.any(Object))
    expect(screen.getByText('pointQrPay.confirming')).toBeInTheDocument()
  })

  it('đang gửi thì nút trả bị khoá', () => {
    payMock.isPending = true
    renderPage()
    expect(screen.getByRole('button', { name: 'pointQrPay.confirmPay' })).toBeDisabled()
  })

  it('polling báo PAID → chuyển sang order-success', async () => {
    payMock.mutate.mockImplementation((_body, { onSuccess }) => onSuccess({ result: QR }))
    pollingState.outcome = 'paid'
    renderPage()

    await userEvent.click(screen.getByRole('button', { name: 'pointQrPay.confirmPay' }))

    expect(await screen.findByText('order-success')).toBeInTheDocument()
  })

  it('polling không xác nhận được (403 / quá 30s) → màn đã ghi nhận', async () => {
    payMock.mutate.mockImplementation((_body, { onSuccess }) => onSuccess({ result: QR }))
    pollingState.outcome = 'unconfirmed'
    renderPage()

    await userEvent.click(screen.getByRole('button', { name: 'pointQrPay.confirmPay' }))

    expect(await screen.findByText('pointQrPay.recorded')).toBeInTheDocument()
  })

  it('158205 không đủ số dư → ở lại màn xem trước và tải lại số dư', async () => {
    payMock.mutate.mockImplementation((_body, { onError }) => onError(axiosError(158205)))
    renderPage()

    await userEvent.click(screen.getByRole('button', { name: 'pointQrPay.confirmPay' }))

    expect(refetchBalance).toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'pointQrPay.confirmPay' })).toBeInTheDocument()
  })

  it.each([160207, 160208, 160213])('lỗi %i khi trả → màn lỗi đúng thông báo', async (code) => {
    payMock.mutate.mockImplementation((_body, { onError }) => onError(axiosError(code)))
    renderPage()

    await userEvent.click(screen.getByRole('button', { name: 'pointQrPay.confirmPay' }))

    expect(screen.getByTestId('point-qr-error')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'pointQrPay.rescan' })).toBeInTheDocument()
  })

  it('lỗi khi xem trước (160212) → màn lỗi', () => {
    previewState.current = { data: undefined, isPending: false, isError: true, error: axiosError(160212) }
    renderPage()
    expect(screen.getByTestId('point-qr-error')).toBeInTheDocument()
  })
})
```

Ghi chú: `formatCurrency(value, '')` (`src/utils/formatCurrency.ts`) dùng dấu phẩy ngăn cách (`44,000 `) và kẹp số âm về 0 — vì vậy cảnh báo thiếu số dư dựa vào `remaining < 0`, không dựa vào chuỗi hiển thị.

- [ ] **Step 2: Chạy test, xác nhận fail**

Run: `npx vitest run src/app/client/point-qr-pay/__tests__/page.test.tsx`
Expected: FAIL — không resolve `../page`.

- [ ] **Step 3: i18n namespace `pointQrPay`**

`src/locales/vi/point-qr-pay.json`:

```json
{
  "pointQrPay": {
    "title": "Trả đơn bằng xu",
    "scanButton": "Quét QR trả bằng xu",
    "scannerTitle": "Quét QR thanh toán xu",
    "scannerHint": "Đưa mã QR trên màn hình thu ngân vào giữa khung",
    "scannerSource": "Mã do nhân viên tạo ở quầy",
    "scannerClose": "Đóng",
    "notPointQr": "Đây không phải QR thanh toán xu",
    "notPointQrHint": "Hãy quét mã QR xu nhân viên đưa cho bạn",
    "amount": "Số xu cần trả",
    "orderCode": "Mã đơn",
    "branch": "Chi nhánh",
    "balance": "Số dư hiện tại",
    "remaining": "Số dư sau khi trả",
    "insufficientWarning": "Số dư có thể không đủ để trả đơn này",
    "confirmPay": "Xác nhận trả",
    "rescan": "Quét lại",
    "statusCompleted": "QR này đã được thanh toán",
    "statusCancelled": "QR đã bị huỷ, vui lòng nhờ nhân viên tạo QR mới",
    "loading": "Đang đọc QR…",
    "confirming": "Đã trả, đang xác nhận đơn…",
    "recorded": "Thanh toán đã được ghi nhận, đơn đang được xử lý",
    "backToCoin": "Về trang Xu",
    "customerOnly": "Chỉ tài khoản khách hàng mới trả được bằng xu"
  }
}
```

`src/locales/en/point-qr-pay.json`:

```json
{
  "pointQrPay": {
    "title": "Pay order with coins",
    "scanButton": "Scan QR to pay with coins",
    "scannerTitle": "Scan coin payment QR",
    "scannerHint": "Point the camera at the QR on the cashier screen",
    "scannerSource": "The code is created by staff at the counter",
    "scannerClose": "Close",
    "notPointQr": "This is not a coin payment QR",
    "notPointQrHint": "Scan the coin QR the staff shows you",
    "amount": "Coins to pay",
    "orderCode": "Order",
    "branch": "Branch",
    "balance": "Current balance",
    "remaining": "Balance after paying",
    "insufficientWarning": "Your balance may not be enough for this order",
    "confirmPay": "Confirm payment",
    "rescan": "Scan again",
    "statusCompleted": "This QR has already been paid",
    "statusCancelled": "This QR has been cancelled, please ask staff for a new one",
    "loading": "Reading QR…",
    "confirming": "Paid, confirming your order…",
    "recorded": "Payment recorded, the order is being processed",
    "backToCoin": "Back to Coins",
    "customerOnly": "Only customer accounts can pay with coins"
  }
}
```

`src/i18n.ts`: thêm `import enPointQrPay from '@/locales/en/point-qr-pay.json'` và `import viPointQrPay from '@/locales/vi/point-qr-pay.json'` cạnh các import cùng ngôn ngữ; thêm `pointQrPay: enPointQrPay,` vào `resources.en` (cạnh `campaign: enCampaign,`), `pointQrPay: viPointQrPay,` vào `resources.vi`, và `'pointQrPay',` vào mảng `ns` (sau `'campaign',`).

- [ ] **Step 4: Hook polling `use-point-qr-order-polling.ts`**

```ts
import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'

import { getOrderBySlug } from '@/api'
import { POINT_QR_ORDER_POLLING_INTERVAL_MS, POINT_QR_ORDER_POLLING_TIMEOUT_MS } from '@/constants'
import { OrderStatus } from '@/types'

export type PointQrPollingOutcome = 'waiting' | 'paid' | 'unconfirmed'

/**
 * Chờ đơn lên PAID sau khi khách trả QR xu (BE chuyển trạng thái qua job, trễ vài giây).
 *
 * `unconfirmed` khi quá thời gian HOẶC không đọc được đơn: người trả hộ không phải chủ
 * đơn nên BE có thể chặn GET /orders/{slug}. Khoản xu đã trừ thành công ở bước trả rồi,
 * nên đây không phải lỗi — chỉ là không theo dõi tiếp được.
 */
export function usePointQrOrderPolling(
  orderSlug: string,
  enabled: boolean,
): { outcome: PointQrPollingOutcome } {
  const active = enabled && !!orderSlug
  const [isTimedOut, setIsTimedOut] = useState(false)

  useEffect(() => {
    setIsTimedOut(false)
    if (!active) return
    const timer = setTimeout(() => setIsTimedOut(true), POINT_QR_ORDER_POLLING_TIMEOUT_MS)
    return () => clearTimeout(timer)
  }, [active])

  const query = useQuery({
    queryKey: ['order', orderSlug, 'point-qr-polling'],
    queryFn: () => getOrderBySlug(orderSlug),
    enabled: active && !isTimedOut,
    refetchInterval: (q) =>
      q.state.data?.result?.status === OrderStatus.PAID ? false : POINT_QR_ORDER_POLLING_INTERVAL_MS,
    retry: false,
    meta: { ignoreGlobalError: true },
  })

  if (!active) return { outcome: 'waiting' }
  if (query.data?.result?.status === OrderStatus.PAID) return { outcome: 'paid' }
  if (query.isError || isTimedOut) return { outcome: 'unconfirmed' }
  return { outcome: 'waiting' }
}
```

- [ ] **Step 5: Component con**

`components/point-qr-error-state.tsx`:

```tsx
import { AlertCircle } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui'
import { getErrorMessageKey } from '@/utils'

interface PointQrErrorStateProps {
  /** Mã lỗi nghiệp vụ BE; ưu tiên hơn `messageKey`. */
  errorCode?: number
  /** Key dịch đầy đủ (vd `pointQrPay.customerOnly`) khi lỗi không đến từ BE. */
  messageKey?: string
  onRescan?: () => void
}

export default function PointQrErrorState({ errorCode, messageKey, onRescan }: PointQrErrorStateProps) {
  const { t } = useTranslation(['pointQrPay', 'toast'])
  const toastKey = getErrorMessageKey(errorCode)
  const message = toastKey
    ? t(toastKey, { ns: 'toast' })
    : messageKey
      ? t(messageKey)
      : t('toast.requestFailed', { ns: 'toast' })

  return (
    <div data-testid="point-qr-error" className="flex flex-col gap-4 items-center p-6 text-center rounded-xl border bg-background">
      <AlertCircle className="w-12 h-12 text-destructive" />
      <p className="font-medium">{message}</p>
      {onRescan && <Button onClick={onRescan}>{t('pointQrPay.rescan')}</Button>}
    </div>
  )
}
```

`components/point-qr-status-state.tsx`:

```tsx
import { CheckCircle2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui'

interface PointQrStatusStateProps {
  variant: 'loading' | 'confirming' | 'recorded'
  onBack?: () => void
}

export default function PointQrStatusState({ variant, onBack }: PointQrStatusStateProps) {
  const { t } = useTranslation('pointQrPay')

  if (variant === 'recorded') {
    return (
      <div className="flex flex-col gap-4 items-center p-6 text-center rounded-xl border bg-background">
        <CheckCircle2 className="w-12 h-12 text-green-600" />
        <p className="font-medium">{t('pointQrPay.recorded')}</p>
        {onBack && <Button onClick={onBack}>{t('pointQrPay.backToCoin')}</Button>}
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4 items-center p-6 text-center rounded-xl border bg-background">
      <div className="w-10 h-10 rounded-full border-b-2 animate-spin border-primary" />
      <p className="text-muted-foreground">
        {variant === 'confirming' ? t('pointQrPay.confirming') : t('pointQrPay.loading')}
      </p>
    </div>
  )
}
```

`components/point-qr-preview-card.tsx`:

```tsx
import { CoinsIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui'
import { ButtonLoading } from '@/components/app/loading'
import { PointPaymentQrStatus } from '@/constants'
import { IPointPaymentQr } from '@/types'
import { formatCurrency } from '@/utils'

interface PointQrPreviewCardProps {
  qr: IPointPaymentQr
  balance?: number
  isPaying: boolean
  onPay: () => void
  onRescan: () => void
}

export default function PointQrPreviewCard({ qr, balance, isPaying, onPay, onRescan }: PointQrPreviewCardProps) {
  const { t } = useTranslation('pointQrPay')
  const isPayable = qr.status === PointPaymentQrStatus.INITIATE
  const remaining = balance != null ? balance - qr.amount : undefined

  const rows: Array<{ label: string; value: string; testId?: string }> = [
    { label: t('pointQrPay.orderCode'), value: qr.orderSlug },
    ...(qr.branchName ? [{ label: t('pointQrPay.branch'), value: qr.branchName }] : []),
    ...(balance != null ? [{ label: t('pointQrPay.balance'), value: formatCurrency(balance, '') }] : []),
    ...(remaining != null
      ? [{ label: t('pointQrPay.remaining'), value: formatCurrency(remaining, ''), testId: 'point-qr-remaining' }]
      : []),
  ]

  return (
    <div className="flex flex-col gap-5 p-6 rounded-xl border bg-background">
      <div className="flex flex-col gap-1 items-center">
        <span className="text-sm text-muted-foreground">{t('pointQrPay.amount')}</span>
        <span data-testid="point-qr-amount" className="flex gap-2 items-center text-3xl font-bold text-primary">
          {formatCurrency(qr.amount, '')}
          <CoinsIcon className="w-6 h-6" />
        </span>
      </div>

      <dl className="flex flex-col gap-2 text-sm">
        {rows.map((row) => (
          <div key={row.label} className="flex justify-between gap-4">
            <dt className="text-muted-foreground">{row.label}</dt>
            <dd data-testid={row.testId} className="font-medium text-right break-all">{row.value}</dd>
          </div>
        ))}
      </dl>

      {!isPayable ? (
        <>
          <p className="text-center font-medium text-destructive">
            {qr.status === PointPaymentQrStatus.COMPLETED
              ? t('pointQrPay.statusCompleted')
              : t('pointQrPay.statusCancelled')}
          </p>
          <Button variant="outline" onClick={onRescan}>{t('pointQrPay.rescan')}</Button>
        </>
      ) : (
        <>
          {remaining != null && remaining < 0 && (
            <p className="text-sm text-center text-orange-600">{t('pointQrPay.insufficientWarning')}</p>
          )}
          <Button disabled={isPaying} onClick={onPay}>
            {isPaying && <ButtonLoading />}
            {t('pointQrPay.confirmPay')}
          </Button>
        </>
      )}
    </div>
  )
}
```

`components/index.ts`:

```ts
export { default as PointQrPreviewCard } from './point-qr-preview-card'
export { default as PointQrErrorState } from './point-qr-error-state'
export { default as PointQrStatusState } from './point-qr-status-state'
```

- [ ] **Step 6: Trang `src/app/client/point-qr-pay/page.tsx`**

```tsx
import { useEffect, useState } from 'react'
import { Helmet } from 'react-helmet'
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'

import { INSUFFICIENT_BALANCE_ERROR, Role, ROUTE } from '@/constants'
import { useGetPointPaymentQr, useGetUserBalance, usePayPointPaymentQr } from '@/hooks'
import { useUserStore } from '@/stores'
import { getApiErrorCode, showErrorToast } from '@/utils'
import { PointQrErrorState, PointQrPreviewCard, PointQrStatusState } from './components'
import { usePointQrOrderPolling } from './use-point-qr-order-polling'

type Phase = 'preview' | 'confirming' | 'recorded'

/** Mã lỗi không xác định (lỗi mạng...) — vẫn phải vào màn lỗi. */
const UNKNOWN_ERROR = -1

export default function PointQrPayPage() {
  const { t } = useTranslation('pointQrPay')
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const userInfo = useUserStore((state) => state.userInfo)

  const qrData = searchParams.get('qrData')?.trim() ?? ''
  const isCustomer = userInfo?.role?.name === Role.CUSTOMER

  const [phase, setPhase] = useState<Phase>('preview')
  const [payErrorCode, setPayErrorCode] = useState<number | undefined>()
  const [paidOrderSlug, setPaidOrderSlug] = useState('')

  const preview = useGetPointPaymentQr(qrData, isCustomer)
  const { data: balanceData, refetch: refetchBalance } = useGetUserBalance(
    userInfo?.slug,
    isCustomer && !!userInfo?.slug,
  )
  const { mutate: pay, isPending: isPaying } = usePayPointPaymentQr()
  const { outcome } = usePointQrOrderPolling(paidOrderSlug, phase === 'confirming')

  useEffect(() => {
    if (phase !== 'confirming' || outcome === 'waiting') return
    // Xu đã trừ ở bước trả: làm mới số dư và lịch sử xu bất kể theo dõi đơn được hay không.
    queryClient.invalidateQueries({ queryKey: ['userBalance'] })
    queryClient.invalidateQueries({ queryKey: ['pointTransactions'] })
    if (outcome === 'paid') {
      navigate(`${ROUTE.CLIENT_ORDER_SUCCESS}/${paidOrderSlug}`, { replace: true })
    } else {
      setPhase('recorded')
    }
  }, [phase, outcome, paidOrderSlug, navigate, queryClient])

  const goRescan = () => navigate(ROUTE.CLIENT_PROFILE_COIN)

  const handlePay = () => {
    if (isPaying) return
    setPayErrorCode(undefined)
    pay(
      { qrData },
      {
        onSuccess: (response) => {
          setPaidOrderSlug(response.result.orderSlug)
          setPhase('confirming')
        },
        onError: (error) => {
          const code = getApiErrorCode(error)
          if (code === INSUFFICIENT_BALANCE_ERROR) {
            showErrorToast(code)
            refetchBalance()
            return
          }
          setPayErrorCode(code ?? UNKNOWN_ERROR)
        },
      },
    )
  }

  if (!qrData) return <Navigate to={ROUTE.CLIENT_PROFILE_COIN} replace />

  const renderContent = () => {
    if (!isCustomer) return <PointQrErrorState messageKey="pointQrPay.customerOnly" />
    if (payErrorCode !== undefined) return <PointQrErrorState errorCode={payErrorCode} onRescan={goRescan} />
    if (phase === 'confirming') return <PointQrStatusState variant="confirming" />
    if (phase === 'recorded') return <PointQrStatusState variant="recorded" onBack={goRescan} />
    if (preview.isError) {
      return <PointQrErrorState errorCode={getApiErrorCode(preview.error) ?? UNKNOWN_ERROR} onRescan={goRescan} />
    }
    if (preview.isPending || !preview.data?.result) return <PointQrStatusState variant="loading" />
    return (
      <PointQrPreviewCard
        qr={preview.data.result}
        balance={balanceData?.result?.points}
        isPaying={isPaying}
        onPay={handlePay}
        onRescan={goRescan}
      />
    )
  }

  return (
    <div className="container py-6 max-w-md">
      <Helmet>
        <title>{t('pointQrPay.title')}</title>
      </Helmet>
      <h1 className="mb-4 text-xl font-semibold">{t('pointQrPay.title')}</h1>
      {renderContent()}
    </div>
  )
}
```

- [ ] **Step 7: Route**

`src/constants/route.ts` — thêm cạnh `CLIENT_PROFILE_COIN`:

```ts
  CLIENT_POINT_QR_PAY: '/point-qr-pay',
```

`src/router/loadable.tsx` — thêm cạnh `CoinPage`:

```ts
// Trả đơn bằng xu qua QR (TRE-481)
export const PointQrPayPage = React.lazy(() =>
  import('@/app/client/point-qr-pay/page').then((module) => ({
    default: module.default,
  })),
)
```

`src/router/index.tsx` — thêm `PointQrPayPage` vào import từ `./loadable` (cùng chỗ `CoinPage`), rồi thêm route ngay sau block `path: ROUTE.CLIENT_PROFILE` (~dòng 1344):

```tsx
          {
            path: ROUTE.CLIENT_POINT_QR_PAY,
            element: <SuspenseElement component={ClientLayout} />,
            children: [
              {
                index: true,
                element: (
                  <ProtectedElement
                    element={<SuspenseElement component={PointQrPayPage} />}
                  />
                ),
              },
            ],
          },
```

- [ ] **Step 8: Chạy test**

Run: `npx vitest run src/app/client/point-qr-pay`
Expected: PASS (14 test).

Run: `npx tsc -b --noEmit && npm run lint`
Expected: không lỗi.

- [ ] **Step 9: Commit**

```bash
git add src/app/client/point-qr-pay src/locales/vi/point-qr-pay.json src/locales/en/point-qr-pay.json src/i18n.ts src/constants/route.ts src/router/loadable.tsx src/router/index.tsx
git commit -m "$(printf 'TaskId: TRE-481-FE (10) Add customer point QR payment page\n\nCo-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>')"
```

---

### Task 10: Nút quét QR xu (header + trang Xu)

**Files:**
- Modify: `src/components/app/dialog/voucher-qr-scanner-dialog.tsx` (prop `labels`)
- Create: `src/components/app/button/point-qr-scan-button.tsx`
- Modify: `src/components/app/button/index.tsx`
- Modify: `src/app/layouts/client/components/client-header.tsx`
- Modify: `src/app/client/profile/components/coin-page.tsx`
- Test: `src/components/app/button/__tests__/point-qr-scan-button.test.tsx`

**Interfaces:**
- Consumes: `isPointPaymentQrData` (Task 1), `ROUTE.CLIENT_POINT_QR_PAY` (Task 9), `ScanRejection` (có sẵn trong dialog)
- Produces:
  - `VoucherQrScannerDialog` prop mới `labels?: { title?: string; hint?: string; source?: string; close?: string }` (không truyền = chữ voucher như cũ)
  - `PointQrScanButton({ variant?: 'icon' | 'full'; className?: string })`

- [ ] **Step 1: Viết test fail**

`src/components/app/button/__tests__/point-qr-scan-button.test.tsx`:

```tsx
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'

import { Role } from '@/constants'
import { useAuthStore, useUserStore } from '@/stores'
import { IUserInfo } from '@/types'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}))

const scanner = vi.hoisted(() => ({ onScanned: undefined as undefined | ((raw: string) => unknown) }))

vi.mock('@/components/app/dialog', () => ({
  VoucherQrScannerDialog: ({ isOpen, onScanned }: { isOpen: boolean; onScanned: (raw: string) => unknown }) => {
    scanner.onScanned = onScanned
    return isOpen ? <div data-testid="scanner" /> : null
  },
}))

const { default: PointQrScanButton } = await import('../point-qr-scan-button')

function LocationProbe() {
  const location = useLocation()
  return <div data-testid="location">{location.pathname + location.search}</div>
}

function renderButton() {
  render(
    <MemoryRouter initialEntries={['/']}>
      <Routes>
        <Route path="/" element={<PointQrScanButton variant="full" />} />
        <Route path="/point-qr-pay" element={<LocationProbe />} />
      </Routes>
    </MemoryRouter>,
  )
}

const VALID = '00020101021238830011ORDER.POINT0164abc&x=1'

describe('PointQrScanButton', () => {
  beforeEach(() => {
    scanner.onScanned = undefined
    useAuthStore.setState({ isAuthenticated: () => true } as never)
    useUserStore.setState({ userInfo: { role: { name: Role.CUSTOMER } } as unknown as IUserInfo })
  })

  it('không hiện với tài khoản không phải khách hàng', () => {
    useUserStore.setState({ userInfo: { role: { name: Role.STAFF } } as unknown as IUserInfo })
    renderButton()
    expect(screen.queryByRole('button', { name: 'pointQrPay.scanButton' })).not.toBeInTheDocument()
  })

  it('không hiện khi chưa đăng nhập', () => {
    useAuthStore.setState({ isAuthenticated: () => false } as never)
    renderButton()
    expect(screen.queryByRole('button', { name: 'pointQrPay.scanButton' })).not.toBeInTheDocument()
  })

  it('chuỗi không phải QR xu → trả ScanRejection, không điều hướng', async () => {
    renderButton()
    await userEvent.click(screen.getByRole('button', { name: 'pointQrPay.scanButton' }))

    const outcome = scanner.onScanned!('https://example.com')

    expect(outcome).toEqual(expect.objectContaining({ message: 'pointQrPay.notPointQr', permanent: false }))
    expect(screen.getByTestId('scanner')).toBeInTheDocument()
  })

  it('QR xu hợp lệ → điều hướng tới /point-qr-pay với qrData đã encode', async () => {
    renderButton()
    await userEvent.click(screen.getByRole('button', { name: 'pointQrPay.scanButton' }))

    scanner.onScanned!(VALID)

    expect(await screen.findByTestId('location')).toHaveTextContent(
      `/point-qr-pay?qrData=${encodeURIComponent(VALID)}`,
    )
  })
})
```

- [ ] **Step 2: Chạy test, xác nhận fail**

Run: `npx vitest run src/components/app/button/__tests__/point-qr-scan-button.test.tsx`
Expected: FAIL — không resolve `../point-qr-scan-button`.

- [ ] **Step 3: Prop `labels` cho `VoucherQrScannerDialog`**

Trong `VoucherQrScannerDialogProps` thêm:

```ts
  /**
   * Đổi chữ cho luồng khác voucher (vd quét QR trả xu). Bỏ trống = chữ voucher như cũ.
   * `close` thay cho nhãn "Nhập mã thủ công" — luồng không có ô nhập tay thì nút đó
   * chỉ là nút đóng.
   */
  labels?: { title?: string; hint?: string; source?: string; close?: string }
```

Destructure `labels` trong tham số component, và ngay sau `const { t } = useTranslation(['voucher'])` thêm:

```ts
  const titleText = labels?.title ?? t('voucher.scanQrCodeTitle')
  const hintText = labels?.hint ?? t('voucher.scanQrCodeHint')
  const sourceText = labels?.source ?? t('voucher.scanQrCodeSource')
  const closeText = labels?.close ?? t('voucher.enterCodeManually')
```

Thay mọi `{t('voucher.scanQrCodeTitle')}` → `{titleText}`, `{t('voucher.scanQrCodeHint')}` → `{hintText}`, `{t('voucher.scanQrCodeSource')}` → `{sourceText}`, `{t('voucher.enterCodeManually')}` → `{closeText}`. Kiểm: `grep -c "voucher.scanQrCodeTitle\|voucher.scanQrCodeHint\|voucher.scanQrCodeSource\|voucher.enterCodeManually" src/components/app/dialog/voucher-qr-scanner-dialog.tsx` ra `4` (chỉ còn trong 4 dòng mặc định).

- [ ] **Step 4: Tạo `src/components/app/button/point-qr-scan-button.tsx`**

```tsx
import { useState } from 'react'
import { ScanLine } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui'
import { VoucherQrScannerDialog } from '@/components/app/dialog'
import type { ScanRejection } from '@/components/app/dialog/voucher-qr-scanner-dialog'
import { Role, ROUTE } from '@/constants'
import { useAuthStore, useUserStore } from '@/stores'
import { cn } from '@/lib'
import { isPointPaymentQrData } from '@/utils'

interface PointQrScanButtonProps {
  /** `icon`: nút nhỏ trên header. `full`: nút có chữ ở trang Xu. */
  variant?: 'icon' | 'full'
  className?: string
}

/** Mở camera quét QR xu do thu ngân tạo, rồi chuyển sang trang xem trước/trả (TRE-481). */
export default function PointQrScanButton({ variant = 'icon', className }: PointQrScanButtonProps) {
  const { t } = useTranslation('pointQrPay')
  const navigate = useNavigate()
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated)
  const userInfo = useUserStore((state) => state.userInfo)
  const [isOpen, setIsOpen] = useState(false)

  if (!isAuthenticated() || userInfo?.role?.name !== Role.CUSTOMER) return null

  const handleScanned = (raw: string): ScanRejection | void => {
    if (!isPointPaymentQrData(raw)) {
      return { message: t('pointQrPay.notPointQr'), hint: t('pointQrPay.notPointQrHint'), permanent: false }
    }
    setIsOpen(false)
    navigate(`${ROUTE.CLIENT_POINT_QR_PAY}?qrData=${encodeURIComponent(raw.trim())}`)
  }

  return (
    <>
      {variant === 'icon' ? (
        <Button
          variant="ghost"
          size="icon"
          aria-label={t('pointQrPay.scanButton')}
          className={cn('text-muted-foreground hover:bg-primary/10 hover:text-primary', className)}
          onClick={() => setIsOpen(true)}
        >
          <ScanLine />
        </Button>
      ) : (
        <Button className={cn('w-full', className)} onClick={() => setIsOpen(true)}>
          <ScanLine className="w-4 h-4" />
          {t('pointQrPay.scanButton')}
        </Button>
      )}
      <VoucherQrScannerDialog
        isOpen={isOpen}
        onOpenChange={setIsOpen}
        onScanned={handleScanned}
        labels={{
          title: t('pointQrPay.scannerTitle'),
          hint: t('pointQrPay.scannerHint'),
          source: t('pointQrPay.scannerSource'),
          close: t('pointQrPay.scannerClose'),
        }}
      />
    </>
  )
}
```

Thêm vào `src/components/app/button/index.tsx`:

```ts
export { default as PointQrScanButton } from './point-qr-scan-button'
```

- [ ] **Step 5: Gắn vào header và trang Xu**

`client-header.tsx`: thêm `import { PointQrScanButton } from '@/components/app/button'`; trong khối `{/* Right content */}`, ngay trước `{/* Notifications */}`:

```tsx
            {/* Quét QR trả bằng xu — chỉ hiện với khách đã đăng nhập */}
            <PointQrScanButton />
```

`src/app/client/profile/components/coin-page.tsx`:

```tsx
import { PointQrScanButton } from '@/components/app/button'
import { CustomerCoinTabsContent } from '@/components/app/tabscontent'

export default function CoinPage() {
  return (
    <div className="flex flex-col gap-4">
      <PointQrScanButton variant="full" />
      <CustomerCoinTabsContent />
    </div>
  )
}
```

- [ ] **Step 6: Chạy test**

Run: `npx vitest run src/components/app/button/__tests__/point-qr-scan-button.test.tsx src/components/app/dialog/__tests__/voucher-qr-scanner-dialog.test.tsx`
Expected: PASS (test dialog cũ vẫn pass vì mặc định giữ chữ voucher).

- [ ] **Step 7: Commit**

```bash
git add src/components/app/dialog/voucher-qr-scanner-dialog.tsx src/components/app/button src/app/layouts/client/components/client-header.tsx src/app/client/profile/components/coin-page.tsx
git commit -m "$(printf 'TaskId: TRE-481-FE (11) Add point QR scan entry in header and coin page\n\nCo-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>')"
```

---

### Task 11: Kiểm tra toàn bộ và chạy tay trên sandbox

**Files:** không sửa code (chỉ sửa nếu phát hiện lỗi — khi đó quay lại task tương ứng, viết test tái hiện trước).

- [ ] **Step 1: Build + toàn bộ test**

Run: `npm run build`
Expected: lint + `tsc -b` + vite build thành công.

Run: `npm run test -- --run`
Expected: PASS toàn bộ. Ghi lại số test pass/fail thực tế.

- [ ] **Step 2: Xác minh hợp đồng API bằng request thật (sandbox)**

Trên trang nhân viên, tạo QR xu cho một đơn, mở DevTools → Network:
- `POST /payment/initiate` response `result` là **object** có `qrCode` (không phải mảng như Swagger ghi). Nếu là mảng → dừng, báo lại trước khi sửa.
- `GET /orders/{slug}` sau khi tạo QR có `payment.paymentMethod = "point"`, `payment.statusCode = "pending"`, `payment.qrCode` khác rỗng (điều kiện của `hasPendingPointQr`). Nếu khác → dừng, báo lại.

- [ ] **Step 3: Chạy tay theo tài liệu kiểm thử BE (2 thiết bị: màn nhân viên + điện thoại khách)**

- [ ] TC01 Tạo QR: chọn Xu → "Tạo QR cho khách quét" → Tạo QR → ảnh QR hiện, đơn vẫn chờ; màn hình phụ hiện QR với tiêu đề "Quét bằng app để trả xu".
- [ ] TC02 Reload trang nhân viên → QR cũ hiện lại, không có lỗi 123008.
- [ ] TC03 Khách B mở menu avatar → "Quét QR trả xu" (ngay dưới "Đơn hàng của tôi"; hoặc nút ở trang Xu) → quét → màn "Xác nhận thanh toán xu": đúng số xu, mã đơn, chi nhánh, số dư hiện tại và số dư sau khi trả.
- [ ] TC04 Khách B (trả hộ đơn của A) xác nhận → "Đã trả, đang xác nhận" → biên nhận "Thanh toán thành công" với ghi chú trả hộ, KHÔNG có nút "Xem chi tiết đơn"; trang nhân viên tự chuyển sang success; số dư B giảm đúng, A không đổi.
- [ ] TC04b Khách A tự quét QR đơn của mình → biên nhận có nút "Xem chi tiết đơn" mở đúng đơn.
- [ ] TC04c Sau biên nhận: tải lại trang / bấm Back → không mở lại màn xem trước của QR vừa trả (URL đã gỡ qrData).
- [ ] TC05 Quét lại QR đã trả → màn "QR này đã được thanh toán".
- [ ] TC06 Khách C số dư thấp → "Số dư sau khi trả" âm màu đỏ, dòng "Số dư không đủ để trả đơn này", nút Thanh toán bị khoá. (Số dư bị trừ ở nơi khác sau khi mở màn → BE trả 158205 → toast + tải lại số dư, nút khoá.)
- [ ] TC07 Quét QR ngân hàng → dải báo "Đây không phải QR thanh toán xu", camera quét tiếp.
- [ ] TC09 Tạo QR xu rồi đổi sang tiền mặt, xác nhận → thanh toán tiền mặt bình thường; quét QR cũ → màn lỗi QR đã huỷ.
- [ ] TC10 Tạo QR xu rồi sửa món → trang nhân viên ẩn QR, cho tạo lại; QR mới mang số tiền mới.
- [ ] TC11 Huỷ đơn khi QR còn chờ → quét → màn lỗi (160208/160209/160213).
- [ ] TC12 Khách trả rồi thu ngân bấm đổi sang tiền mặt ngay → toast "QR này đã được thanh toán", trang tiếp tục chờ và lên success.
- [ ] TC13 Đăng nhập nhân viên mở `/point-qr-pay?qrData=...` → ClientLayout đá tài khoản không phải khách về trang đăng nhập (màn "Chỉ tài khoản khách hàng..." chỉ là lớp chặn thứ hai trong trang).
- [ ] TC14 Đang ở biên nhận hoặc màn lỗi → quét QR khác từ menu avatar → hiện màn xem trước của QR mới, không còn kết quả/lỗi cũ.
- [ ] TC15 Tắt mạng ngay khi bấm Thanh toán → màn "Chưa rõ kết quả thanh toán…" có nút "Xem lịch sử xu"; bật mạng lại, kiểm tra lịch sử xu rồi quét lại → nếu đã trừ thì màn xem trước báo "QR này đã được thanh toán".
- [ ] TC16 Màn xác nhận ở mobile: nút Thanh toán dính đáy nằm trên thanh điều hướng dưới, cuộn xuống thấy ghi chú điểm tích lũy; kiểm tra cả dark mode.
- [ ] Hồi quy: xu kiểu "Chủ đơn trả" (quét thẻ và QR danh tính) trả được ngay; chuyển khoản hiện QR, tải/xuất/in QR; tiền mặt; thẻ; trang thanh toán phía khách.

- [ ] **Step 4: Báo cáo**

Ghi kết quả từng mục ở Step 3 (pass/fail + ảnh chụp nếu fail) và 3 câu hỏi mở cho BE ở spec mục 7, kèm câu trả lời thực tế cho câu "khách B có đọc được đơn của A không" từ TC04.
