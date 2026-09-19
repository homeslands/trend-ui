# Trả xu qua QR: trả lời các điểm cần chốt với BE

- Ngày: 2026-09-19
- Nguồn BE: nhánh `features/TRE-480-BE`, commit `1b8190fe1` (2026-09-18), repo `order/app/order-api`. Đường dẫn file bên dưới tính từ `app/order-api/src/`.
- Nguồn app: repo `mobile-movie-app` (nhánh hiện tại). Các đường dẫn `app/...`, `hooks/...`, `components/...`, `providers/...` trong mục 5 và 6 là của repo này.
- Quy ước: **A** là chủ đơn, **B** là người quét QR và trả bằng xu của mình.

## Tóm tắt

| # | Câu hỏi | Kết luận | Còn phải hỏi BE? |
|---|---|---|---|
| 1 | Response API xem trước | Đã rõ tên field. Không có danh sách món, không có tên chủ đơn. | Không |
| 2 | Mã lỗi khi huỷ đơn | Huỷ đơn luôn ra **160213**. Sửa đơn ra **160208**. Tài liệu BE ghi sai. | Chỉ cần BE sửa tài liệu |
| 3 | Thông tin người trả | **BE đã trả** trong `GET /orders/{slug}`, ở `payment.pointPaymentQr.paidBy`. Sheet ghi "chưa hiện" là cũ. | Có, về quyền riêng tư số điện thoại |
| 4 | Điểm tích lũy | A nhận, B không nhận. | Không. Chỉ cần chốt câu chữ |
| 5 | A có được báo không | BE gửi FCM `order-paid` cho A. App hiện màn thành công nhưng **không tải lại đơn**, cần sửa phía app. | Không |
| 6 | Lịch sử xu của B | Có giao dịch trừ xu, ghi mã đơn của A. Mô tả giống hệt khi tự trả. | Có, nếu muốn mô tả khác đi |

---

## 1. Response của API xem trước

`GET /payment/qr/point?qrData=` (role Customer) và `POST /payment/qr/point/pay` trả về cùng một DTO: `PointPaymentQrResponseDto` (`qr-payment/qr-payment.dto.ts:50`). Hàm map nằm ở `qr-payment/qr-payment.service.ts:573-586`.

```ts
interface PointPaymentQrResponse {
  slug: string
  code: string          // mã 64 ký tự hex, không phải mã đơn hiển thị cho khách
  amount: number        // số xu = order.subtotal lúc tạo QR
  status: 'initiate' | 'completed' | 'cancelled'
  orderSlug: string
  branchName?: string
  paidAt?: string       // chỉ có khi status = completed
  createdAt: string
}
```

- **Không có** danh sách món, tên hay số điện thoại chủ đơn, mã tham chiếu đơn (`referenceNumber`), hay số dư của B.
- API xem trước **không báo lỗi** khi QR đã trả hoặc đã huỷ. Nó trả `status` bình thường, app tự đọc `status` để hiện màn tương ứng. Chỉ API trả mới ném 160207/160208.
- **Mã đơn:** response chỉ có `orderSlug`. Nếu màn xác nhận của B muốn hiện mã đơn dễ đọc (`referenceNumber`) thì phải xin BE thêm field. B không đọc được đơn của A qua `GET /orders/{slug}` nếu API đó kiểm tra chủ đơn, nên không lấy thêm được từ phía app.
- **Tên chủ đơn:** hiện không trả, và nên giữ như vậy. B không cần biết A là ai để trả hộ. Nếu nhóm muốn hiện thì phải thống nhất với BE và nghĩ tới quyền riêng tư của A, vì ai có ảnh QR cũng xem trước được.

## 2. Mã lỗi khi huỷ đơn

Tài liệu BE ghi 160208/160209, nhưng code trả **160213**. Lý do nằm ở thứ tự kiểm tra.

Thứ tự kiểm tra (`qr-payment.service.ts:310-353` và `:362-442`):

1. Chuỗi QR không đọc được → **160212**
2. Không tìm thấy QR theo `code` → **160206**
3. `orderSlug`, `branchSlug` hoặc `amount` trong QR không khớp dữ liệu đã lưu → **160213**
4. QR đã `completed` → **160207**. QR không còn `initiate` → **160208** (chỉ ở API trả)
5. Đơn không còn `PENDING`, payment đã bị thay, hoặc số tiền lệch → **160209**
6. B không đủ xu → **158205**

Hai trường hợp khác nhau:

- **Huỷ đơn → 160213.** Huỷ đơn là soft delete (`order/order.service.ts:220`, `order/order.utils.ts:227`). Khi tải lại QR, TypeORM bỏ qua đơn đã soft delete, nên `pointPaymentQr.order` là `null`. Bước 3 so `orderSlug` với `undefined`, lệch, nên ném 160213 trước khi tới bước 4. Cả API xem trước lẫn API trả đều ra 160213.
- **Sửa đơn (đổi món hoặc số lượng) → 160208.** `cancelPayment` chuyển QR sang `cancelled` (`payment/payment.utils.ts:58-88`). Đơn vẫn còn và số tiền trong QR vẫn khớp bản đã lưu, nên bước 3 qua. Khi đó:
  - API xem trước trả `status: 'cancelled'`, không báo lỗi.
  - API trả ném 160208.
- **160209** chỉ xảy ra khi hai thao tác chạy cùng lúc, ví dụ nhân viên đổi phương thức đúng lúc B bấm trả.

**Câu chữ đề xuất:**

| Mã | Câu hiển thị |
|---|---|
| 160213 | Mã QR không còn khớp với đơn. Đơn có thể đã bị huỷ hoặc sửa. Vui lòng nhờ nhân viên tạo mã mới. |
| 160208 | Mã QR đã bị huỷ. Vui lòng nhờ nhân viên tạo mã mới. |

Nên dùng chung một màn lỗi có nút "Quét lại" cho 160208, 160209 và 160213, giống bản web (`order-ui/src/app/client/point-qr-pay`).

**Việc cần BE làm:** sửa tài liệu cho khớp code, không phải sửa code.

## 3. Thông tin người trả

Sheet ghi "chưa hiện thằng trả tiền", nhưng commit mới nhất của BE (`1b8190fe1`) đã thêm thông tin này.

- Bảng `point_payment_qr_tbl` có cột `paid_by_column` (`qr-payment/entity/point-payment-qr.entity.ts:39-42`), được ghi khi B trả (`qr-payment.service.ts:456-461`).
- Trong `GET /orders/{slug}`, nếu đơn trả bằng xu thì BE gắn thêm `payment.pointPaymentQr` (`order/order.service.ts:1781`, DTO ở `order/order.dto.ts:209`):

```ts
payment.pointPaymentQr?: {
  status: 'initiate' | 'completed' | 'cancelled'
  paidAt?: string
  paidBy?: {
    slug: string
    phonenumber: string   // số đầy đủ, không che
    firstName?: string
    lastName?: string
  }
} | null                  // null khi A tự trả bằng xu, không qua QR
```

- `payment.userId` cũng được đổi sang B khi B trả (`qr-payment.service.ts:449-453`).
- Response của API trả (`POST /payment/qr/point/pay`) **không** có người trả và số dư còn lại. App của B phải tự tải lại số dư.

**Cần chốt với BE:** `paidBy.phonenumber` trả **nguyên số** cho bất kỳ ai đọc được đơn, gồm cả A. Đề nghị BE che số (ví dụ `0324***894`, giống màn hình khách) hoặc bỏ hẳn, chỉ giữ tên. Nếu BE không đổi thì app phải tự che trước khi hiện.

**Phía app:** màn chi tiết đơn của A có thể hiện "Đã được {tên B} trả bằng xu" khi `payment.pointPaymentQr?.paidBy` có giá trị. Phải cập nhật type `IOrderPayment` cho có field này.

## 4. Điểm tích lũy

- Sau khi đơn chuyển sang PAID, job cộng điểm cho **chủ đơn**: `addPointsForOrder({ userId: order.owner.id, ... })` (`job/job.service.ts:169-170`). Nhánh BE không đổi đoạn này.
- Trả bằng xu vẫn được tích điểm, vì `addPointsForOrder` không kiểm tra phương thức thanh toán.
- Nếu A là khách mặc định (không có tài khoản) thì không ai được điểm.
- B không nhận gì ngoài việc bị trừ xu.

**Câu chữ đề xuất cho màn xác nhận của B** (đặt dưới số dư sau khi trả, chữ nhỏ):

> Bạn đang trả hộ đơn này. Điểm tích lũy của đơn sẽ được cộng cho người đặt đơn, không cộng cho bạn.

Nếu muốn ngắn hơn: *"Điểm tích lũy của đơn thuộc về người đặt đơn."*

Không cần hỏi BE, chỉ cần PO chốt câu chữ.

## 5. Khách A có được báo không

**Phía BE:** có. Khi B trả, BE phát sự kiện `PAYMENT_PAID` (`qr-payment.service.ts:486`). Job chuyển đơn sang PAID rồi gọi `sendNotificationAfterOrderIsPaid` (`job/job.service.ts:209`). Hàm này gửi thông báo `order-paid` cho `order.owner.id`, có `metadata.order = order.slug` (`notification/notification.utils.ts:86-101`), và đẩy FCM tới thiết bị của A. Đây là cùng một đường với mọi phương thức thanh toán khác. BE không gửi gì cho B.

**Phía app:** `app/payment/[order].tsx` hiện có một nửa.

- `usePaymentStatusDetector` (`hooks/use-payment-status-detector.ts:52-65`) coi đơn là đã trả khi store có thông báo `order-paid` chưa đọc cho đúng đơn. Màn chuyển sang giao diện thành công (`[order].tsx:1102`) **bất kể A đang chọn phương thức nào**.
- **Lỗi 1:** khi có FCM, hook chỉ tải lại đơn nếu A đang chọn chuyển khoản (`use-payment-status-detector.ts:111-121`). Với các phương thức khác, màn hiện "thành công" nhưng dữ liệu đơn vẫn cũ.
- **Lỗi 2:** polling (10s, 15s, 20s, 30s) cũng chỉ chạy cho chuyển khoản sau khi A đã gửi (`:77-105`). Ngoài ra không có `refetchInterval`. Tải lại khi quay lại màn bị giới hạn 30 giây một lần (`[order].tsx:829-856`).
- FCM lúc app đang mở được nhận ở `hooks/use-notification-listener.ts:50-92`. Listener này chỉ chạy khi A đã đăng nhập (`providers/notification-provider.tsx:31`). A là khách vãng lai thì không nhận được gì, chỉ còn kéo để tải lại.
- `app/order/[id].tsx:110-123` và `app/profile/history.tsx:472-482` có tải lại khi có `order-paid`. Nhưng cả hai chỉ xét `notifications[0]`, nên sẽ bỏ lỡ nếu thông báo này không phải cái mới nhất.

**Việc cần làm phía app** (không cần BE):

1. Trong `use-payment-status-detector.ts`, tải lại đơn khi nhận FCM `order-paid` với mọi phương thức, không chỉ chuyển khoản.
2. Tuỳ chọn: tải lại khi app quay lại foreground trong lúc đang ở màn thanh toán.

## 6. Lịch sử xu của B

Khi B trả, BE tạo giao dịch xu ngay trong API trả (`qr-payment.service.ts:467-476`):

| Field | Giá trị |
|---|---|
| `type` | `out` |
| `desc` | `Sử dụng {amount} xu thanh toán đơn hàng`, giống hệt khi A tự trả |
| `objectType` | `order` |
| `objectSlug` | slug đơn của **A** |
| `points` | số xu của QR |
| `userSlug` | slug của **B** |
| `balance` | số dư của B sau khi trừ |

- Xu của B bị trừ ngay trong API trả, trong cùng transaction với khoá dòng. Job bỏ qua bước trừ xu cho đơn trả qua QR (`job/job.service.ts:117-128`), nên A không bị trừ lần nữa.
- Tạo giao dịch nằm trong `try/catch`, lỗi thì chỉ ghi log (`:477-483`). Nếu lỗi xảy ra, B bị trừ xu nhưng lịch sử không có dòng tương ứng. Hiếm, nhưng nên báo BE.

**Phía app:**

- Thẻ giao dịch hiện nguyên văn `desc` (`components/coin/coin-transaction-card.tsx:158-160`).
- Màn chi tiết hiện `#{objectSlug}` cho giao dịch trừ (`app/profile/coin-transaction-detail-sheet.tsx:309-323`). Nút xem đơn đang bị comment (`:240-250`, `:377-384`).

Như vậy B thấy "Sử dụng 22.400 xu thanh toán đơn hàng" kèm slug đơn của A, và không phân biệt được với đơn của chính mình. Nếu bật lại nút xem đơn thì B có thể mở đơn của A và bị chặn quyền.

**Cần chốt với BE:** đổi `desc` cho trường hợp trả hộ, ví dụ `Trả hộ đơn hàng {referenceNumber} bằng {amount} xu`. Hoặc thêm một field phân biệt, để app tự dịch và ẩn nút xem đơn.

---

## Danh sách gửi BE

1. Sửa tài liệu mã lỗi: huỷ đơn ra 160213, sửa đơn ra 160208 (API trả) hoặc `status: cancelled` (API xem trước).
2. Che hoặc bỏ `paidBy.phonenumber` trong `GET /orders/{slug}`.
3. Nếu cần hiện mã đơn dễ đọc trên màn xác nhận của B: thêm `referenceNumber` vào `PointPaymentQrResponseDto`.
4. Đổi `desc` hoặc thêm field phân biệt cho giao dịch xu trả hộ.
5. Lưu ý: nếu tạo giao dịch xu lỗi, B bị trừ xu mà lịch sử không ghi lại.
