# Nhập tiền khách đưa và tính tiền thừa khi thanh toán tiền mặt

Ngày: 2026-09-15
Ticket: TRE-479-FE
Phạm vi sửa: **chỉ trong `app/order-ui`**. Không đụng `order-api`, không đổi API.
Demo UI đã chốt: https://claude.ai/artifact/3MaeTpuCd5YB4HAgVH8cZ2 (bố cục A)

## 1. Bối cảnh

Ở màn thanh toán của thu ngân (`/system/payment`, `src/app/system/payment/payment-page.tsx`),
khi chọn tiền mặt, bấm "Thanh toán" sẽ gọi `initiatePayment({ orderSlug, paymentMethod })`.
Backend (`CashStrategy.process`) tạo payment `COMPLETED` với `amount = order.subtotal` rồi
FE chuyển ngay sang trang thành công.

Thu ngân không có chỗ nhập số tiền khách đưa, nên phải tự nhẩm tiền thừa. Nhẩm sai thì
thối sai, và khách cũng không có gì để soát.

Mục tiêu của ticket là **hỗ trợ thu ngân thối tiền cho đúng**. Không lưu số liệu này cho
việc đối soát, nên không cần backend.

## 2. Quyết định đã chốt

| # | Quyết định |
|---|---|
| 1 | Ô nhập tiền khách đưa **không bắt buộc**. Để trống thì thanh toán như hiện nay. |
| 2 | **Chỉ làm FE.** Không lưu DB, không in lên hoá đơn. |
| 3 | Màn hình phụ của khách **có** hiện "Khách đưa" và "Tiền thừa". |
| 4 | **Bố cục A:** khối tiền mặt nằm ở cột phải của `StaffPaymentMethodSelect`, cùng chỗ mã QR chuyển khoản. |
| 5 | Nhãn là **"Tiền thừa"**. Khi đưa thiếu thì nhãn đổi thành "Còn thiếu". |
| 6 | Giữ nguyên `StaffPaymentMethodRadioGroup`. Không đổi sang tab như mẫu thiết kế. |
| 7 | Màu và thành phần UI theo theme hiện có (`--primary`, `--muted`, `--destructive`, shadcn `Button`/`Input`). |
| 8 | Thanh toán thẻ quà tặng bằng tiền mặt nằm **ngoài phạm vi** (màn hình phụ chưa hỗ trợ đơn thẻ quà tặng). |

## 3. Hành vi

### 3.1 Số tiền cần thu

`amountDue = subtotal < 2000 ? 0 : subtotal`, với `subtotal = order.subtotal` lấy từ API.

Quy tắc dưới 2.000đ giống backend (`payment.service.ts`, nhánh `CASH`: đặt `subtotal = 0`
và ghi phần đó vào `loss`). Khi `amountDue = 0` thì không hiện ô nhập, chỉ hiện dòng
"Đơn dưới 2.000đ được miễn thu".

### 3.2 Trạng thái của ô nhập

| Trạng thái | Điều kiện | Hiển thị | Nút "Thanh toán" |
|---|---|---|---|
| `empty` | chưa nhập | "Tiền thừa 0 đ" (màu mờ) | bật |
| `short` | `received < amountDue` | viền ô nhập đỏ, "Còn thiếu X", dòng gợi ý đỏ | **khoá** |
| `exact` / `change` | `received >= amountDue` | "Tiền thừa X", màu `primary` khi X > 0 | bật |
| `large` | `received - amountDue >= 1.000.000` | như `change`, thêm cảnh báo cam "kiểm tra có gõ thừa số 0 không" | bật |

Ngoài việc khoá nút, `handleConfirmPayment` cũng phải tự kiểm tra lại trạng thái `short`.
Làm vậy để phím Enter hay một lần gọi lại hàm cũng không vượt qua được.

### 3.3 Nút gợi ý mệnh giá

Tối đa 4 nút, theo thứ tự:
1. Đúng `amountDue`.
2. Làm tròn `amountDue` lên bội số 50.000, 100.000, 500.000. Bỏ giá trị trùng và giá trị không lớn hơn `amountDue`.
3. Nếu chưa đủ 4 nút thì thêm các bội số 1.000.000 lớn hơn `amountDue`.

Ví dụ: 35.000 → `35.000, 50.000, 100.000, 500.000`. 186.000 → `186.000, 200.000, 500.000, 1.000.000`.

Bấm nút sẽ đặt `received` bằng giá trị đó, và ô nhập hiện đúng số này (chỉ có một nguồn
dữ liệu). Nút đang có giá trị bằng `received` được đánh dấu chọn.

### 3.4 Ô nhập

- `NumericFormat` (thư viện `react-number-format`, dự án đã dùng) với `customInput={Input}`,
  `thousandSeparator`, `allowNegative={false}`, `decimalScale={0}`, tối đa 10 chữ số.
- Xoá hết nội dung thì `received = null`, tức trạng thái `empty`.
- Nút "Xoá" nhỏ trong ô nhập, chỉ hiện khi có giá trị.
- Nhấn Enter trong ô nhập thì gọi xác nhận thanh toán nếu nút đang bật.
- Tự focus vào ô khi thu ngân vừa chọn tiền mặt.

### 3.5 Khi nào ô nhập bị làm trống

| Sự kiện | `cashReceived` |
|---|---|
| Đổi sang đơn khác (slug khác) | xoá |
| Đổi sang phương thức khác tiền mặt | xoá |
| Áp hoặc huỷ voucher, điểm tích luỹ (cùng đơn, `initializePayment` được gọi lại) | **giữ**, tiền thừa tự tính lại theo `subtotal` mới |
| Thanh toán thành công hoặc đơn hết hạn (`clearPaymentData`) | xoá |

### 3.6 Màn hình phụ của khách

Chỉ hiện khi đồng thời có đủ: `mode === 'payment'`, `paymentData.paymentMethod === CASH`,
`cashReceived != null` và `amountDue > 0`.

Hai dòng mới nằm ngay dưới "Tổng thanh toán", trong cùng thẻ tổng tiền, cách phía trên
bằng một đường kẻ đứt:
- "Khách đưa X"
- "Tiền thừa X" (chữ lớn, `text-primary`), hoặc "Còn thiếu X" (`text-destructive`)

Ràng buộc bố cục (`customer-display/page.tsx`, ghi chú về khung ngang 1024x600): hai dòng
này chỉ xuất hiện khi thanh toán tiền mặt, lúc đó **không có thẻ QR**, nên không chạm tới
mức chiều cao tối thiểu 180px của ảnh QR. Vẫn dùng `whitespace-nowrap` như dòng tổng tiền.

## 4. Kiến trúc

### 4.1 Luồng dữ liệu

```
payment-page.tsx
  ├─ đọc  paymentData.cashReceived   (useOrderFlowStore)
  ├─ ghi  setCashReceived(n | null)
  ├─ tính amountDue = getCashAmountDue(order.subtotal)
  └─ render <StaffPaymentMethodSelect sidePanel={isCash ? <StaffCashTenderedPanel …/> : undefined} />

useOrderFlowStore (persist, localStorage 'order-flow-store')
  └─ paymentData.cashReceived  ──(đồng bộ giữa các tab)──►  customer-display
                                                               └─ buildDisplayView → view.cash
```

Nguồn dữ liệu duy nhất là `paymentData.cashReceived` trong store. Màn hình phụ đã đọc
store này qua `use-customer-display-sync`, nên không cần thêm kênh đồng bộ nào.

### 4.2 Các đơn vị

**a) `src/utils/cash-tendered.ts`** (hàm thuần, export qua `src/utils/index.ts`)

```ts
export type CashTenderStatus = 'empty' | 'short' | 'exact' | 'change' | 'large'

export interface ICashTenderResult {
  status: CashTenderStatus
  change: number    // >= 0
  shortage: number  // >= 0
}

export function getCashAmountDue(subtotal: number | null | undefined): number
export function calculateCashTender(amountDue: number, received: number | null): ICashTenderResult
export function suggestCashAmounts(amountDue: number): number[]
```

Hằng số đặt trong `src/constants/payment.ts`:
`CASH_FREE_THRESHOLD = 2000`, `CASH_LARGE_CHANGE_WARNING = 1_000_000`,
`CASH_SUGGESTION_STEPS = [50_000, 100_000, 500_000]`, `CASH_MAX_DIGITS = 10`.

**b) `src/app/system/payment/staff-cash-tendered-panel.tsx`** (component chỉ hiển thị, nằm cạnh `bank-card.tsx`)

```ts
interface StaffCashTenderedPanelProps {
  amountDue: number
  value: number | null
  onChange: (value: number | null) => void
  onSubmit?: () => void   // Enter
}
```

Component không đọc store và không biết tới đơn hàng. Nhờ vậy dễ test và sau này gắn
được vào thẻ quà tặng.

**c) `StaffPaymentMethodSelect`**: thêm prop tuỳ chọn `sidePanel?: ReactNode`.

- Chia 2 cột khi `qrCode` có giá trị **hoặc** có `sidePanel`: `grid-cols-1 lg:grid-cols-2`.
- Cột phải hiện `sidePanel`, có `border-t` và `lg:border-t-0 lg:border-l`. Nếu có cả hai thì
  **`sidePanel` được ưu tiên**. Lý do: `payment-page` truyền `qrCode` theo `hasValidPaymentAndQr`
  mà không xét phương thức đang chọn, nên đơn đã tạo QR rồi đổi sang tiền mặt vẫn có `qrCode`.
  Nếu ưu tiên QR thì khối tiền mặt sẽ bị ẩn.
- Không truyền prop này thì hành vi giống hệt hiện tại. Component này hiện chỉ được dùng ở `payment-page.tsx:926`.

Dùng slot thay vì để `components/app/select` import ngược vào `app/system/payment`.

**d) `useOrderFlowStore`** (`src/stores/order-flow.store.ts`)

- `IPaymentData`: thêm `cashReceived?: number | null`.
- Action mới: `setCashReceived(amount: number | null)`. Không làm gì nếu chưa có `paymentData`.
- `updatePaymentMethod`: đặt `cashReceived = null` khi phương thức mới **không phải** CASH; chọn
  CASH thì giữ (ô nhập đã hiện và nhận số từ lúc CASH còn đang chờ xác thực voucher).
- `initializePayment`: giữ `previous.cashReceived` khi `previous.paymentMethod` bằng phương thức
  mới, ngược lại là `null`. Vì `previous` đã được lọc theo slug (TRE-476), đơn khác sẽ tự nhận `null`.
- Không cần tăng `version` persist: trường mới là tuỳ chọn, dữ liệu cũ không có trường này
  vẫn đọc được.

**e) `buildDisplayView`** (`customer-display/display-view.ts`)

Thêm vào `ICustomerDisplayView`:

```ts
cash: { received: number; change: number; shortage: number } | null
```

Chỉ khác `null` khi thoả điều kiện ở mục 3.6. Tiền thừa tính bằng `calculateCashTender(getCashAmountDue(grandTotal), received)`.
`grandTotal` ở bước thanh toán đã là `paymentOrder.subtotal`, cùng nguồn với màn thu ngân.

**f) `customer-display/page.tsx`**: render `view.cash` bên trong thẻ tổng tiền, dưới dòng "Tổng thanh toán".

### 4.3 Thay đổi ở `payment-page.tsx`

- `const amountDue = getCashAmountDue(orderData?.subtotal)`
- `const cashTender = calculateCashTender(amountDue, paymentData?.cashReceived ?? null)`
- `const isCashShortage = paymentMethod === PaymentMethod.CASH && cashTender.status === 'short'`
- Nút "Thanh toán": thêm `isCashShortage` vào điều kiện `disabled`.
- `handleConfirmPayment`: nhánh `CASH` thoát sớm nếu `isCashShortage`.
- Truyền `sidePanel` khi `paymentMethod === PaymentMethod.CASH`.

## 5. i18n

Namespace `menu`, trong object `paymentMethod`, cho cả `src/locales/vi/menu.json` và `src/locales/en/menu.json`:

| Key | vi | en |
|---|---|---|
| `cashReceived` | Tiền khách đưa | Cash received |
| `cashAmountDue` | Cần thu | Amount due |
| `cashReceivedPlaceholder` | Nhập số tiền khác... | Enter another amount... |
| `cashChange` | Tiền thừa | Change |
| `cashShortage` | Còn thiếu | Short by |
| `cashShortageHint` | Khách đưa chưa đủ. Nhập lại số tiền, hoặc xoá ô này nếu khách đưa đúng số tiền. | Not enough cash. Re-enter the amount, or clear it if the customer paid the exact amount. |
| `cashLargeChangeWarning` | Tiền thừa {{amount}} khá lớn. Kiểm tra xem có gõ thừa số 0 không. | Change of {{amount}} is unusually large. Check for an extra zero. |
| `cashFreeOrder` | Đơn dưới 2.000đ được miễn thu, không cần nhập tiền khách đưa. | Orders under 2,000đ are not charged, so no cash is needed. |
| `cashClear` | Xoá | Clear |

Số tiền hiển thị qua `formatCurrency` hiện có (dạng `35,000 đ`). Demo dùng dấu chấm chỉ để minh hoạ.

## 6. Kiểm thử

| Mức | File | Nội dung |
|---|---|---|
| Unit | `src/utils/__tests__/cash-tendered.test.ts` | ngưỡng 2.000; `empty/short/exact/change/large`; gợi ý cho 35.000, 186.000, 500.000, 999.000, 2.000 (không trùng, luôn lớn hơn số cần thu, tối đa 4) |
| Store | `src/stores/__tests__/order-flow-cash-received.test.ts` (theo kiểu `order-flow-payment-slug.test.ts`) | `setCashReceived`; `updatePaymentMethod` xoá khi đổi method, giữ khi cùng method; `initializePayment` giữ khi cùng slug, xoá khi khác slug; `clearPaymentData` |
| View | `customer-display/__tests__/display-view.test.ts` | `cash` là `null` khi không phải CASH, khi chưa nhập, khi `amountDue = 0`; đúng `change` và `shortage`; tính lại khi `subtotal` đổi |
| Component | `src/app/system/payment/__tests__/staff-cash-tendered-panel.test.tsx` | bấm nút gợi ý gọi `onChange`; thiếu tiền thì hiện "Còn thiếu"; Enter gọi `onSubmit`; nút Xoá |
| Thủ công | dev server | chọn tiền mặt ở `/system/payment` → nhập tiền → xem màn hình phụ ở tab khác → áp voucher → đổi method → thanh toán |

`npm run build` (lint + tsc) phải qua.

## 7. Ngoài phạm vi

- Lưu `cashReceived` và `change` vào DB, in lên hoá đơn hoặc báo cáo.
- Hiện tiền thừa trên trang thanh toán thành công (`ORDER_SUCCESS`). Thu ngân đã thấy số tiền
  thừa trước khi bấm xác nhận.
- Thẻ quà tặng thanh toán bằng tiền mặt.
- Màn thanh toán của khách (`src/app/client/payment`).
- Đổi radio phương thức thanh toán sang tab.
