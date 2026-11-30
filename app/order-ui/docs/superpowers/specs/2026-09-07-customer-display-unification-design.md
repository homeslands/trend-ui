# Đồng nhất màn hình phụ + dứt vòng lặp React #185

Ngày: 2026-09-07
Phạm vi sửa: **chỉ trong `app/order-ui`**. Không đụng `order-api`.

## 1. Bối cảnh

### 1.1 Sự cố đang xảy ra trên staging

Tạo đơn → bấm thanh toán chuyển khoản (hiện QR) → sửa đơn (bớt 1 món, thêm 1
món) → bấm "Cập nhật" → toàn trang rơi vào error boundary với
`Minified React error #185` ("Maximum update depth exceeded").

Chuỗi nhân quả đã truy được:

1. Backend huỷ payment khi món thay đổi. `order-item.service.ts` gọi
   `paymentUtils.cancelPayment`, hàm này set `deletedAt` (soft-delete). Từ đó
   `GET order` trả về `payment = null`.
2. `setOrderFromAPI` (`src/stores/order-flow.store.ts:898`) lại cố tình ghép
   payment cũ trong store vào order mới khi API không có payment còn store còn
   `qrCode`.
3. `handleSyncOrderData` (`src/app/system/payment/payment-page.tsx:183-219`) lấy
   `apiHasPayment !== storeHasPayment` làm điều kiện sync. API `false`, store
   `true` → điều kiện luôn đúng → sync → store lại nhét payment vào → điều kiện
   **vẫn** đúng. Mỗi vòng `setOrderFromAPI` tạo `paymentData`/`orderData` mới, mà
   `paymentData?.orderData` nằm trong deps của `useCallback` → `useEffect` chạy
   lại → lặp vô hạn.

Đã dựng test mô phỏng đúng predicate `shouldSync` + `setOrderFromAPI` thật:

| Kịch bản | Số lần sync trước khi hội tụ |
|---|---|
| Store có QR, order bị sửa món (API trả `payment = null`) | **50/50 — không hội tụ** |
| Store không có QR | 1 — hội tụ ngay |

Khớp đúng mô tả: chỉ hỏng khi đã hiện QR.

### 1.2 Màn hình phụ đang không đồng nhất

Layout JSX của màn phụ vốn đã dùng chung. Cái phân mảnh là phần **dẫn xuất dữ
liệu**: 9 khối `switch (dataSource)` riêng lẻ (món, voucher, khách, loại đơn,
bàn, ghi chú, địa chỉ, SĐT giao hàng, phí ship), 3 nhánh bóc trường của món, 3
nhánh khớp `displayItem`, 2 nhánh chọn công thức tính tiền.

Ba lệch đang tồn tại, đều là sản phẩm của cấu trúc đó:

| Lệch | Hậu quả |
|---|---|
| ORDERING: màn phụ trả `deliveryFee = 0` và dùng `calculateCartTotals` (không nhận phí), trong khi thu ngân cộng phí (`cart-content.tsx:129-137`) | **Khách nhìn thấy tổng nhỏ hơn số thu ngân thu** |
| UPDATING: phí ship được cộng vào tổng qua biến `deliveryFee`, nhưng dòng hiển thị đọc `currentDeliveryFee` vốn trả `0` | Tổng không khớp với các dòng cộng lại |
| Che SĐT/địa chỉ chỉ áp ở PAYMENT | Hai màn kia phơi PII trên màn quay ra quầy |

## 2. Quyết định thiết kế

Hợp lưu ba nhánh dẫn xuất thành **một view-model duy nhất**, thay vì vá từng
điểm lệch. Lý do: đồng nhất giữa ba nhánh song song không giữ được bằng kỷ luật
— trường mới thêm vào lại phải nhớ sửa đủ ba chỗ. Hợp lưu rồi test chỗ hợp lưu
thì đồng nhất trở thành thứ test giữ.

Đã cân nhắc và loại: đẩy chuẩn hoá vào `order-flow.store.ts` (store không nhìn
thấy order từ API, không gọi được query phí ship — cả hai đều là hook; và store
đang là file 1800+ dòng chứa đúng phần logic vừa gây ra #185).

## 3. Thiết kế

### 3.1 Chuẩn hoá dữ liệu

Mắt xích: `transformOrderItemToOrderDetail` (`src/utils/cart.ts:18`) biến
`IOrderItem[]` → `IOrderDetail[]`. Cả ORDERING (`orderingData.orderItems`) lẫn
UPDATING (`updateDraft.orderItems`) đều giữ món dưới dạng `IOrderItem[]`, còn
PAYMENT thì server trả sẵn `IOrderDetail[]`. Ba nguồn quy về một dạng được:

| Mode | Món thô | Sau chuẩn hoá |
|---|---|---|
| ORDERING | `orderingData.orderItems` | `transformOrderItemToOrderDetail(...)` |
| UPDATING | `updateDraft.orderItems` | `transformOrderItemToOrderDetail(...)` |
| PAYMENT | `orderData.orderItems` | dùng thẳng |

Rồi **một** đường tính duy nhất cho cả ba:
`calculateOrderItemDisplay` → `calculatePlacedOrderTotals`.

Hai chỗ `transformOrderItemToOrderDetail` đang làm rơi dữ liệu, phải vá trong
lớp chuẩn hoá (không sửa hàm util chung, để không ảnh hưởng các nơi khác đang
gọi nó):

- Không mang `isCustomPrice` / `customPrice`. Hôm nay chưa lộ vì vòng lặp render
  đọc từ item **thô**; hợp lưu sẽ phá ràng buộc ngầm đó.
- Không mang `name` → lấy `item.name ?? variant.product.name`.
- **Không đảm bảo có `variant.product`.** `calculateOrderItemDisplay` lấy cả
  `name` lẫn `productSlug` từ `item.variant.product.*`. Món ở bước ORDERING nhận
  `variant` từ `product.product.variants[0]` (`system-menus.tsx:82-99`) — mảng
  variant lồng trong product của menu API, nên back-reference `product` rất có
  thể vắng mặt lúc chạy dù kiểu `IProductVariant` khai báo là có. Lớp chuẩn hoá
  phải tự dựng back-reference từ chính trường của món:
  `product: item.variant?.product ?? { slug: item.productSlug ?? item.slug, name: item.name }`.
  Không làm bước này thì món ở ORDERING rơi vào `name: ''` / `productSlug: ''` và
  không khớp được `displayItem` — đây là lý do code hiện tại phải dùng
  `calculateCartItemDisplay` riêng cho cart. Task 1 của kế hoạch phải chứng minh
  bằng test với món dựng đúng như `system-menus.tsx` tạo ra.

### 3.2 View-model

Tệp mới: `src/app/system/customer-display/use-display-view.ts`

Một hàm **thuần** `buildDisplayView(input): CustomerDisplayView` cộng một hook
mỏng `useDisplayView()` chỉ làm việc gom input (store slices, order từ API, phí
ship). Toàn bộ logic quyết định nằm trong hàm thuần để test được không cần render.

```ts
type CustomerDisplayView = {
  mode: 'ordering' | 'payment' | 'updating' | 'none'
  items: DisplayRow[]          // name, note, quantity, unitPrice, lineTotal
  customer: {
    name, phone, type, table, note, deliveryAddress, deliveryPhone
  }
  money: {
    subtotalBeforeDiscount, discount, deliveryFee, grandTotal,
    hasCustomPriceItems
  }
  qr: { code, awaiting, createdAt }
  masked: boolean
}
```

`page.tsx` sau đó chỉ render view-model. 9 khối `switch`, 3 nhánh bóc trường
món, 3 nhánh khớp `displayItem`, 2 nhánh chọn công thức tiền đều biến mất.

Hai định nghĩa chốt để khỏi diễn giải hai cách:

- `qr.awaiting` = `mode === 'payment' && paymentMethod === BANK_TRANSFER && !code`
  (giữ nguyên nghĩa `isAwaitingQrCode` hiện tại: chỉ hiện thẻ QR khi thật sự có
  mã hoặc đang chờ mã chuyển khoản được tạo).
- `masked` = `!isRevealed`, với `isRevealed` đọc từ
  `customer-display-signal.store` như hiện nay.
- Branch slug cho `useCalculateDeliveryFee` ở mode ORDERING lấy từ
  `useUserStore().userInfo?.branch?.slug` — cửa sổ màn phụ dùng chung localStorage
  với cửa sổ thu ngân nên đọc được, giống hệt cách `cart-content.tsx` lấy.

### 3.3 Quy tắc tiền

**Quy tắc 1 — số khách thấy = số thu ngân thu.** Phí ship và điểm tích luỹ lấy
đúng nguồn mà màn thu ngân tương ứng đang dùng:

| Mode | Phí ship | Điểm tích luỹ |
|---|---|---|
| ORDERING | `useCalculateDeliveryFee(parseKm(orderingData.deliveryDistance), branch)`, gate `type === DELIVERY` — sao y `cart-content.tsx:129-137` | `0` |
| UPDATING | `updateDraft.deliveryFee` | `originalOrder.accumulatedPointsToUse` |
| PAYMENT | `orderData.deliveryFee` | `orderData.accumulatedPointsToUse` |

`IOrderingData` không có trường `deliveryFee` (chỉ có `deliveryDistance`), nên
ORDERING bắt buộc tính qua hook — đây chính là chỗ vá lỗi khách thấy tổng nhỏ hơn
số thu thật.

**Quy tắc 2 — dòng hiển thị và số cộng vào tổng phải là cùng một biến.** Bỏ hẳn
`currentDeliveryFee`. Nguồn thứ hai chính là thứ đẻ ra lỗi "cộng phí nhưng ẩn
dòng" ở màn cập nhật.

**Quy tắc 3 — giữ nguyên luật TRE-476.** Ở PAYMENT, `grandTotal` và
`subtotalBeforeDiscount` lấy từ `orderData.subtotal` / `orderData.originalSubtotal`
của server: đó là con số dùng dựng QR và là số khách thật sự trả. Hai mode kia
chưa có đơn trên server nên dùng số tính ở client.

**Hệ quả đã biết và chấp nhận:** ở ORDERING màn phụ sẽ **thêm** dòng phí giao
hàng và tổng tiền **tăng** đúng bằng phí ship. Đây là sửa cho khớp, không phải
hồi quy.

Ghi chú đã kiểm chứng: `calculateCartTotals` và `calculatePlacedOrderTotals`
khớp nhau về voucher (AT_LEAST_ONE: bản cart cộng `item.voucherDiscount` =
`round(value% × original)`, đúng bằng cái bản placed tính lại). Khác biệt thật
chỉ là bản cart không nhận phí ship và ghim `accumulatedPointsToUse: 0`. Nên
chuyển cả ba mode sang `calculatePlacedOrderTotals` không đổi số ở nhánh voucher.

### 3.4 Che PII và nút hé ở cả 3 màn

- `shouldMaskPersonalInfo`: bỏ điều kiện bước, từ
  `currentStep === PAYMENT && !isRevealed` thành **`!isRevealed`**. Che thành mặc
  định của màn phụ, không còn là đặc lệ của một bước.
- Tách nút hé (hiện là JSX nội tuyến ở `payment-page.tsx:624-641`) thành component
  dùng chung `RevealOnCustomerDisplayButton` trong `src/components/app/button/`,
  gói `reveal()` + toast + nhãn. Gắn vào cả ba màn: thanh toán (thay chỗ cũ),
  giỏ hàng thu ngân (`cart-content.tsx`), khối cập nhật đơn
  (`update-order-content.tsx`).

Nút hé không dùng lại được ở cả ba thì "che ở cả 3" biến thành "khách không soát
được thông tin ở 2 màn" — nên hai việc này đi liền, không tách.

### 3.5 Dứt vòng lặp #185

**Phát hiện quyết định:** `paymentData.orderData` chỉ có **một** người ghi duy
nhất là `setOrderFromAPI`. `initiatePayment` chỉ ghi `qrCode`, không ghi
`orderData.payment`. Suy ra `existingPayment` tồn tại ⇔ API **đã từng** xác nhận
payment đó. Nghĩa là nhánh "giữ payment cũ" chỉ kích hoạt đúng trong tình huống
payment bị xoá thật, chứ không bao giờ chạy trong tình huống nó định bảo vệ
(API trả thiếu tạm thời). **Nó không bảo vệ gì cả — chỉ hồi sinh một QR đã chết.**

Sửa hai lớp:

1. **Gốc — store (`setOrderFromAPI`):** bỏ nhánh `existingPayment && hasQrCodeInStore`.
   Khi API báo không còn payment thì dọn luôn `qrCode`, `isQrValid`, `paymentSlug`,
   `paymentAmount`. QR đã bị BE huỷ mà vẫn bày lên màn quay ra quầy là đúng loại
   rủi ro TRE-476 xử lý: khách quét một mã ghi số tiền cũ.

2. **Lớp chặn — `payment-page.tsx`:** hôm nay `shouldSync` so **API với store**,
   mà store được phép bất đồng ý với API, nên phép so không có điểm dừng. Đổi
   thành so **API với lần API gần nhất đã sync**: chữ ký
   `slug | payment.slug | subtotal | số món | voucher.slug`, giữ trong `useRef`,
   chỉ sync khi chữ ký đổi. Phép so này luôn hội tụ bất kể chính sách gộp của
   store về sau đổi thế nào — một bất đồng thuận tương lai sẽ thoái hoá thành
   "không sync" chứ không thành crash.

Lớp 2 giữ lại kể cả khi lớp 1 đã đủ: đây là defense-in-depth có chủ đích, vì
hạng lỗi này hỏng ở dạng sập trắng toàn trang giữa lúc thu ngân đang thu tiền.

## 4. Tệp bị đụng

| Tệp | Việc |
|---|---|
| `src/app/system/customer-display/use-display-view.ts` | **mới** — `buildDisplayView` (thuần) + `useDisplayView` |
| `src/app/system/customer-display/page.tsx` | bỏ 9 `switch` + 3 nhánh bóc món + 3 nhánh khớp display + 2 nhánh tính tiền; render theo view-model; `masked = !isRevealed` |
| `src/stores/order-flow.store.ts` | `setOrderFromAPI`: bỏ nhánh hồi sinh payment, dọn QR khi API bỏ payment |
| `src/app/system/payment/payment-page.tsx` | `shouldSync` đổi sang chữ ký API; thay nút hé nội tuyến bằng component chung |
| `src/components/app/button/reveal-on-customer-display.tsx` | **mới** — nút hé dùng chung |
| `src/app/system/menu/components/cart-content.tsx` | gắn nút hé |
| `src/app/system/update-order/components/update-order-content.tsx` | gắn nút hé |

## 5. Test

| Test | Giữ điều gì |
|---|---|
| Bảng `buildDisplayView`: cùng một đơn qua cả 3 mode | **Đồng nhất** — cùng bộ dòng tiền, cùng con số (trừ QR và luật server-total ở 3.3/quy tắc 3) |
| `setOrderFromAPI`: API bỏ payment → payment + QR bị dọn | Không hồi sinh QR đã chết |
| Hồi quy #185: vòng sync dừng sau đúng 1 lần | Không lặp vô hạn (khung test đã dựng lúc chẩn đoán, hiện chạy 50/50) |
| Render màn phụ ở cả 3 bước → SĐT bị che; có tín hiệu hé → hiện đủ | Quy tắc PII mới |
| 7/8 file test sẵn có trong `customer-display/__tests__/` phải xanh nguyên | Các quyết định của TRE-476 |

**Một test hiện có phải bị viết lại, không được để xanh bằng cách né:**
`page-privacy-masking.test.tsx:147` đang assert *"hiện đầy đủ số điện thoại và
địa chỉ ở bước đặt món để khách soát"*. Đó là quyết định cũ của TRE-476, và
mục 3.4 đảo nó có chủ đích. Test này phải đổi thành "che ở bước đặt món, và hiện
đủ khi thu ngân bấm hé" — kèm comment ghi lý do đổi, để lần sau đọc lại không
tưởng là hồi quy. Đây là thay đổi hành vi được duyệt, không phải test hỏng.

## 6. Rủi ro

- **Tổng tiền ở ORDERING đổi số** (tăng đúng bằng phí ship). Chủ đích, mục 3.3.
- **`page.tsx` là file 1076 dòng dày comment giải thích quyết định cũ.** Khi bỏ
  các `switch`, phải giữ nguyên các comment về ngân sách chiều cao, `min-h-0`,
  sàn 180px của ảnh QR — chúng ghi lại những lần hỏng đã trả giá, không phải chú
  thích trang trí.
- **Bỏ nhánh hồi sinh payment đổi hành vi màn phụ**: QR sẽ biến mất ngay khi BE
  huỷ payment, thay vì nán lại. Đúng ý định, nhưng là thay đổi thấy được ở quầy.
