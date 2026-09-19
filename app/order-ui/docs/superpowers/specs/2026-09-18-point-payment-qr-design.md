# Thanh toán xu qua QR (TRE-481-FE) — Thiết kế

- Ngày: 2026-09-18
- Nhánh: `feature/TRE-481-fe-payment-implement-order-point-payment-via-qr-code`
- BE: TRE-480-BE (`features/TRE-480-BE`), đã test API pass
- Nguồn: tài liệu kiểm thử BE (artifact "Kiểm thử QR xu"), sheet testcase API, Swagger sandbox `https://sandbox.order.cmsiot.net/api/api-docs`

## 1. Mục tiêu

Nhân viên tạo một QR xu cho đơn đang chờ thanh toán. Bất kỳ khách hàng đã đăng nhập nào quét QR đó trong app đều trả được đơn bằng xu của chính mình (trả hộ). Luồng cũ "chủ đơn tự trả" (`self`) giữ nguyên.

## 2. Hợp đồng API (theo Swagger sandbox)

| Việc | API | Quyền | Body / Query | Result |
|---|---|---|---|---|
| Tạo QR | `POST /payment/initiate` | Nhân viên | `{ orderSlug, paymentMethod: 'point', pointPaymentType: 'qr' }` | `PaymentResponseDto` (`qrCode` là PNG data URL) |
| Xem trước | `GET /payment/qr/point?qrData=` | Khách hàng | `qrData` = chuỗi quét được | `PointPaymentQrResponseDto` |
| Trả | `POST /payment/qr/point/pay` | Khách hàng | `{ qrData }` | `PointPaymentQrResponseDto` |

```ts
interface IPointPaymentQr {
  slug: string
  code: string
  amount: number
  status: 'initiate' | 'cancelled' | 'completed'
  orderSlug: string
  branchName?: string
  paidAt?: string
  createdAt: string
}
```

Ghi chú hợp đồng:
- `pointPaymentType` mặc định `self`. `PaymentResponseDto` **không** trả `pointPaymentType` → FE tự suy ra (mục 3.3).
- Response không có người trả và số dư còn lại.
- Swagger ghi `initiate.result` là mảng; code FE hiện dùng như object. Xác minh bằng request thật khi triển khai.
- Chuỗi QR theo EMVCo: `000201 010212 38..0011ORDER.POINT0164<code> 54..<amount> 5802VN 62..<orderSlug><branchSlug> 6304<CRC>`.
- Đơn chuyển sang PAID bất đồng bộ (qua job queue) vài giây sau khi trả.

## 3. Trang thanh toán nhân viên

### 3.1 Luồng
1. Chọn **Xu** → hiện 2 lựa chọn con, chưa mặc định kiểu nào (nút xác nhận khoá tới khi chọn):
   - **Chủ đơn trả** (`self`): luồng cũ nguyên vẹn (dialog quét thẻ/QR danh tính, badge, xác nhận).
   - **Tạo QR cho khách quét** (`qr`): không cần thẻ/token; nút xác nhận đổi nhãn "Tạo QR".
2. Bấm Tạo QR → `initiatePayment({ orderSlug, paymentMethod: POINT, pointPaymentType: QR })` → `updateQrCode(qrCode)` → refetch đơn → bật polling 2s.
3. Hiện ảnh QR ở vị trí QR chuyển khoản, kèm số xu (= `subtotal`) và ghi chú "Khách quét bằng app Order để trả bằng xu của mình". Nút tải/xuất/in QR hoạt động như chuyển khoản.
4. Polling thấy `OrderStatus.PAID` → `signalPaid()` → xoá store → `ORDER_SUCCESS` (luồng cũ).

### 3.2 Thay đổi code
- `constants/payment.ts`: thêm `enum PointPaymentType { SELF = 'self', QR = 'qr' }`.
- `types/dish.type.ts`: `IInitiatePaymentRequest.pointPaymentType?: PointPaymentType`.
- `stores/order-flow.store.ts`: `IPaymentData.pointPaymentType?`; `updatePaymentMethod(method, transactionId?, qrToken?, pointPaymentType?)`. **Không** reset `qrCode` khi đổi method (giữ hành vi chuyển khoản hiện tại); thay vào đó hàm thuần `resolveStaffQrDisplay` chỉ trả QR khi `order.payment.paymentMethod` khớp phương thức đang chọn.
- `app/system/payment/payment-page.tsx`:
  - `isPointReady` = true khi type `qr`.
  - `handleConfirmPayment` nhánh POINT: `qr` → giống BANK_TRANSFER (initiate, lưu QR, polling); `self` giữ nguyên.
  - Điều kiện bật polling thêm POINT có QR đang chờ.
  - `hasValidPaymentAndQr` nhận cả POINT.
- `components/app/select/staff-payment-method-select.tsx`: sửa điều kiện hiện QR từ `paymentMethod[0] === BANK_TRANSFER` (sai: phần tử đầu danh sách) thành phương thức **đang chọn** ∈ {BANK_TRANSFER, POINT + qr}.
- `components/app/radio/staff-payment-method-radio-group.tsx`: thêm lựa chọn con ở **cả 2 nhánh render**; tách component mới `PointPaymentTypeOptions`.
- `app/system/customer-display/display-view.ts`: `qr.awaiting` thêm POINT có QR.

### 3.3 Reload / quay lại đơn
- Hàm thuần `resolvePointPaymentType(order)`: payment POINT + `statusCode` pending + có `qrCode` → `qr` (kiểu `self` hoàn tất ngay nên không bao giờ pending).
- Có QR đang chờ và `payment.amount === subtotal` → mỗi slug một lần, tự chọn lại POINT + `qr`, hiện lại QR cũ + polling, **không** gọi initiate lại (sẽ bị 123008).
- Đơn có payment POINT (chờ hoặc đã trả) mà chưa PAID → luôn polling, bất kể thu ngân đang chọn phương thức nào (đơn lên PAID qua job).
- `payment.amount !== subtotal` (đơn bị sửa, BE đã huỷ QR) → ẩn QR, cho tạo lại.

### 3.4 Đổi phương thức khi QR đang chờ
Chỉ reset store. BE tự huỷ QR cũ khi initiate phương thức mới. Nếu BE trả 160207 (khách vừa trả) → toast "Khách đã trả bằng xu", tiếp tục polling, không mở luồng phương thức mới.

## 4. Luồng khách hàng

### 4.1 Điểm vào
Component `PointQrScanButton`, chỉ hiện khi đã đăng nhập role CUSTOMER:
- `app/layouts/client/components/client-header.tsx`: icon `ScanLine` cạnh giỏ hàng.
- Trang `/profile/coin`: nút "Quét QR trả bằng xu" cạnh số dư.

Bấm → mở `VoucherQrScannerDialog` (tái dùng, chỉ đổi tiêu đề qua props). `onScanned(raw)`:
1. `isPointPaymentQrData(raw)` (bắt đầu `0002` và chứa `ORDER.POINT`) sai → trả `ScanRejection` "Đây không phải QR thanh toán xu", camera quét tiếp, không gọi API.
2. Đúng → đóng dialog, điều hướng `ROUTE.CLIENT_POINT_QR_PAY` = `/point-qr-pay?qrData=<encodeURIComponent(raw)>`.

### 4.2 Trang `/point-qr-pay`
Nằm trong `ProtectedElement` khách. Chưa đăng nhập / hết phiên → login. `ProtectedElement` chỉ lưu pathname (không query), nên sau login khách về `/point-qr-pay` không có `qrData` → chuyển về `/profile/coin` để quét lại. Chấp nhận được vì nút quét chỉ hiện khi đã đăng nhập. Role không phải CUSTOMER → màn "Chỉ tài khoản khách hàng mới trả được bằng xu", không gọi API. Thiếu `qrData` → về `/profile/coin`.

| Trạng thái | Dữ liệu | Hiển thị |
|---|---|---|
| Xem trước | `useGetPointPaymentQr(qrData)` | Số xu, mã đơn, chi nhánh, số dư hiện tại (`useGetUserBalance`), số dư sau khi trả; nút "Xác nhận trả X xu" |
| Đang xác nhận | `usePayPointPaymentQr` thành công → polling `GET /orders/{orderSlug}` 2s | Spinner "Đã trả, đang xác nhận đơn…", nút bị khoá |
| Hoàn tất | Đơn PAID | Invalidate `['userBalance']`, `['pointTransactions']` → `CLIENT_ORDER_SUCCESS/{orderSlug}` |

Chi tiết:
- Xem trước `status !== 'initiate'`: `completed` → "QR đã được thanh toán"; `cancelled` → "QR đã bị huỷ, nhờ nhân viên tạo lại". Ẩn nút trả, có nút "Quét lại".
- Số dư < `amount`: cảnh báo trước, nút vẫn bấm được; BE quyết định (158205).
- Nút trả khoá theo `isPending` để chặn bấm hai lần.
- Polling dừng sau 30s, hoặc khi `GET /orders/{slug}` trả 403/404 (khách B không có quyền đọc đơn của A) → màn "Thanh toán đã được ghi nhận, đơn đang xử lý" + nút về trang Xu. Vẫn invalidate balance và lịch sử xu.
- Không thêm store: `qrData` nằm trên URL nên reload an toàn.

### 4.3 Code mới
- `src/api/point-payment-qr.ts`: `getPointPaymentQr(qrData)`, `payPointPaymentQr({ qrData })` qua `import { http } from '@/utils'` như mọi file `src/api/*` khác (`@/utils` export `src/utils/http.ts`; `http.unified.ts` không được dùng ở đâu — CLAUDE.md ghi ngược lại là đã cũ).
- `src/hooks/use-point-payment-qr.ts`: `useGetPointPaymentQr` (`useQuery`, `retry: false`, `meta.ignoreGlobalError`), `usePayPointPaymentQr` (`useMutation`, `meta.ignoreGlobalError`).
- `src/types/point-payment-qr.type.ts`: `IPointPaymentQr`, `IPayPointPaymentQrRequest`.
- `src/utils/point-payment-qr.ts`: `isPointPaymentQrData`.
- `QUERYKEY.pointPaymentQr` trong `src/constants/query.ts`.
- `src/app/client/point-qr-pay/page.tsx` + component con (`PointQrPreviewCard`, `PointQrErrorState`, `PointQrConfirmingState`).
- Route: `constants/route.ts`, `router/index.tsx`, `router/loadable.tsx`.
- i18n: namespace `pointQrPay` (vi, en).

## 5. Xử lý lỗi

Thêm vào `errorCodes` (`src/utils/toast.ts`) và `src/locales/{vi,en}/toast.json`:

| Mã | Thông báo (vi) | Trang khách | Trang nhân viên |
|---|---|---|---|
| 160206 | Không tìm thấy QR thanh toán xu | Màn lỗi + Quét lại | – |
| 160207 | QR này đã được thanh toán | Màn lỗi + Quét lại | Toast info, tiếp tục polling |
| 160208 | QR đã bị huỷ, vui lòng nhờ nhân viên tạo QR mới | Màn lỗi + Quét lại | – |
| 160209 | Đơn hàng không còn thanh toán được | Màn lỗi + Quét lại | Refetch đơn |
| 160210 | Thiếu dữ liệu QR | Về `/profile/coin` | – |
| 160211 | Không tạo được QR thanh toán xu, vui lòng thử lại | – | Toast |
| 160212 | QR không hợp lệ | Màn lỗi + Quét lại | – |
| 160213 | QR không khớp với đơn hàng (đơn có thể đã bị sửa hoặc huỷ) | Màn lỗi + Quét lại | – |
| 158205 | Không đủ số dư xu (đã có) | Toast, ở lại xem trước, refetch số dư | Luồng cũ |
| 123008 | Đơn đã có thanh toán (đã có) | – | Toast chung (đã có) + refetch đơn để hiện lại QR |
| 105002 | Không tìm thấy chi nhánh | – | Toast |

Trang khách hiện lỗi qua `PointQrErrorState`, lấy `response.data.statusCode` → `errorCodes`; mã lạ → `toast.requestFailed`. Hook đặt `ignoreGlobalError` nên không bị toast trùng.

Lưu ý: khi đơn bị huỷ sau khi tạo QR, BE thực tế trả **160213** (tài liệu BE ghi 160208/160209). FE xử lý đủ cả dải mã nên không phụ thuộc mã cụ thể.

### Trường hợp biên
1. Hai khách quét cùng lúc: BE chặn; người sau nhận 160207.
2. Sửa đơn sau khi tạo QR: nhân viên thấy QR ẩn, tạo lại; khách cầm QR cũ nhận 160208/160213.
3. Đổi sang tiền mặt đúng lúc khách vừa trả: 160207 → toast + tiếp tục polling (mục 3.4).
4. QR lạ / QR chuyển khoản: bị chặn phía client; chuỗi giả mạo có `ORDER.POINT` bị BE trả 160212.
5. Khách tự quét QR đơn của mình: được phép, trừ xu chính mình.
6. Nhân viên mở `/point-qr-pay`: chặn theo role, không gọi API.
7. `qrData` trên URL: luôn encode/decode (~150 ký tự).
8. Camera bị từ chối / in-app browser: `VoucherQrScannerDialog` đã xử lý.

## 6. Kiểm thử

TDD với Vitest + Testing Library, test đặt trong `__tests__/` cạnh file.

Unit:
- `isPointPaymentQrData`: nhận EMVCo point hợp lệ; từ chối VietQR, URL, chuỗi rỗng.
- `order-flow.store`: lưu `pointPaymentType`; **không** reset `qrCode` khi đổi method/type (xem §3.2 — thẩm quyền); `resolveStaffQrDisplay` quyết định QR nào được bày dựa trên `order.payment.paymentMethod` khớp phương thức đang chọn; `setOrderFromAPI` giữ QR POINT đang chờ.
- `resolvePointPaymentType`: POINT pending + qrCode → `qr`; `amount !== subtotal` → QR hết hiệu lực; còn lại → `self`/không xác định.
- `toast.ts`: 160206–160213 có key, key có ở cả vi và en.

Component / hook (mock API):
- `PointPaymentTypeOptions`: chọn QR → `onSubmit(POINT, undefined, undefined, 'qr')`; chọn self → mở dialog quét như cũ.
- Trang `/point-qr-pay`: xem trước hợp lệ; status completed/cancelled ẩn nút; trả → khoá nút → polling → điều hướng khi PAID; 158205 ở lại + refetch số dư; 160207/160208/160213 hiện đúng thông báo; polling 403/quá 30s → màn "đã ghi nhận".
- `PointQrScanButton`: chuỗi sai → `ScanRejection`, không điều hướng; chuỗi đúng → điều hướng với `qrData` đã encode.
- Trang nhân viên nhánh POINT+qr: initiate gửi `pointPaymentType: 'qr'`, hiện QR, bật polling; 123008 → refetch, không toast lỗi.

Kiểm tra tay trên sandbox: TC01–TC13 của tài liệu BE qua UI trên 2 thiết bị (màn hình nhân viên + điện thoại khách), ưu tiên TC09, TC10, TC12. Hồi quy: xu `self` (thẻ + QR danh tính), chuyển khoản, tiền mặt, thẻ, màn hình phụ, trang thanh toán khách. Trước PR: `npm run build`, `npm run test`.

## 7. Ngoài phạm vi / câu hỏi cho BE
- Trả về người trả (và số dư còn lại) để nhân viên thấy "Khách X đã trả" — chưa có trong response.
- Sửa annotation Swagger `initiate.result` (mảng hay object).
- Xác nhận khách B có đọc được `GET /orders/{slug}` của đơn A không. FE đã có fallback (mục 4.2).
- Luồng `self` với đơn chưa gắn chủ (chủ = nhân viên → không đủ số dư) giữ nguyên hành vi cũ.
