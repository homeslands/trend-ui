import {
  calculateCashTender,
  calculateOrderItemDisplay,
  calculatePlacedOrderTotals,
  getCashAmountDue,
  transformOrderItemToOrderDetail,
} from '@/utils'
import { PaymentMethod, PointPaymentType, VOUCHER_TYPE } from '@/constants'
import { IOrder, IOrderDetail, IOrderItem, OrderTypeEnum } from '@/types'
import { IProduct } from '@/types/product.type'
import { IOrderingData, IPaymentData, IUpdatingData } from '@/stores'
import { resolveStaffQrDisplay } from '@/app/system/payment/staff-qr-display'

import {
  buildDiscountLines,
  IDiscountLine,
  maskPhoneNumber,
  pickOrderForSlug,
  shortenAddress,
  sumDiscounts,
} from './utils'

export type DisplayMode = 'ordering' | 'payment' | 'updating' | 'none'

export interface IDisplayRow {
  key: string
  name: string
  note: string
  quantity: number
  unitPrice: number
  /** Giá niêm yết để gạch ngang khi món đang được giảm; `null` khi không giảm (TRE-479). */
  originalUnitPrice: number | null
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
    /** Từng khoản giảm giá khác 0; `discount` là tổng của chúng (TRE-479). */
    discountLines: IDiscountLine[]
    deliveryFee: number
    grandTotal: number
    hasCustomPriceItems: boolean
  }
  qr: {
    code: string
    /** Loại mã đang bày: quyết định tiêu đề thẻ QR trên màn khách. */
    kind: 'bank-transfer' | 'point'
    awaiting: boolean
    createdAt: string | null
  }
  /** Tiền khách đưa khi trả tiền mặt ở bước thanh toán, `null` khi không áp dụng (TRE-479). */
  cash: {
    received: number
    change: number
    shortage: number
  } | null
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
        // Đường tính tiền (`calculateOrderItemDisplay`) đọc `variant.price`, trong khi giá
        // HIỆU LỰC của món nháp nằm ở `originalPrice` (và ở `customPrice` với món giá tuỳ
        // chỉnh — `variant.price` lúc đó chỉ là giá tham khảo, có khi bằng 0). Không đồng bộ
        // hai chỗ này thì tổng tiền khách nhìn thấy lệch khỏi số thu ngân thu, và tệ hơn là
        // lệch ngay với chính các dòng món phía trên nó (§3.3 Quy tắc 1). Đây cũng là chỗ
        // đóng hai đường lệch khác: món chọn size L nhưng `variant` còn lưu size M, và
        // khuyến mãi tính trên `originalPrice` ở màn thu ngân.
        price: raw.isCustomPrice
          ? (raw.customPrice ?? 0)
          : (raw.originalPrice ?? variant?.price ?? 0),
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
  // Hai chốt chặn, cả hai đều là TRE-476, đừng bỏ chốt nào:
  //
  //   1. Gate theo `mode`. Bốn chuỗi ternary bên dưới đều có dạng
  //      `ordering ? … : updating ? … : paymentOrder`, nên mode 'none' DÙNG CHUNG nhánh cuối
  //      với 'payment'. Không gate thì `paymentData` của phiên trước còn nằm trong
  //      localStorage sẽ bày lại món, tên và SĐT của ĐƠN TRƯỚC ở đúng lúc màn hình phải
  //      trống — đường tới đó có thật: `system-menus.tsx` đặt lại step ORDERING mà không
  //      dọn `paymentData`, còn `useClearPaymentDataOnLeave` chạy trễ một macrotask và có
  //      những đường (crash, đóng tab) nó không chạy.
  //
  //   2. Lọc `paymentData.orderData` theo `orderSlug` của chính nó. Bản ghi localStorage cũ
  //      (hoặc bất kỳ đường ghi nào sót lại) có thể mang đơn của khách TRƯỚC dù slug hiện
  //      tại đã đổi. `apiOrder` đã được `useDisplayView` lọc trước khi truyền vào.
  const paymentOrder =
    mode === 'payment'
      ? (pickOrderForSlug(paymentData?.orderData, paymentData?.orderSlug ?? '') ??
        apiOrder ??
        null)
      : null

  // ----- Nguồn theo mode -----
  const details: IOrderDetail[] =
    mode === 'ordering'
      ? toOrderDetails(orderingData?.orderItems ?? [])
      : mode === 'updating'
        ? toOrderDetails(updateDraft?.orderItems ?? [])
        : (paymentOrder?.orderItems ?? [])

  const hasCustomPriceItems = details.some(
    (item) =>
      (item as { isCustomPrice?: boolean }).isCustomPrice === true ||
      ((item as { customPrice?: number }).customPrice ?? 0) > 0,
  )

  const voucher =
    mode === 'ordering'
      ? (orderingData?.voucher ?? null)
      : mode === 'updating'
        ? (updateDraft?.voucher ?? null)
        : (paymentOrder?.voucher ?? null)

  // Phí ship và điểm tích luỹ lấy đúng nguồn màn thu ngân tương ứng đang dùng, để số
  // khách NHÌN THẤY bằng đúng số khách TRẢ. `IOrderingData` không có trường phí ship
  // (chỉ có `deliveryDistance`) nên bước đặt món phải nhận từ ngoài vào.
  //
  // Đơn có món giá tuỳ chỉnh thì giá tính tiền là giá nhân viên nhập tay, và màn thu ngân
  // KHÔNG cộng thêm gì lên trên nó (xem nhánh `hasCustomPriceItems` ở `cart-content.tsx` và
  // `update-order-content.tsx`). Màn phụ cộng thêm phí ship là bày cho khách một con số
  // không ai thu.
  const deliveryFee = hasCustomPriceItems
    ? 0
    : mode === 'ordering'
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

  const items: IDisplayRow[] = details.map((detail, index) => {
    const productSlug = detail.variant?.product?.slug ?? ''
    // `calculateOrderItemDisplay` map 1:1 theo thứ tự mảng đầu vào, nên khớp theo chỉ số
    // là khớp CHÍNH XÁC từng dòng. Khớp theo `productSlug` thì một đơn có hai dòng cùng
    // sản phẩm khác biến thể (size M và size L) sẽ lấy nhầm giá của dòng đầu cho dòng sau.
    const shown = displayItems[index]
    const custom = (detail as { customPrice?: number }).customPrice
    const isCustom =
      (detail as { isCustomPrice?: boolean }).isCustomPrice === true ||
      (custom ?? 0) > 0

    // Công thức này phải khớp TỪNG VẾ với màn thu ngân (`payment-page.tsx`, và mã cũ của
    // chính màn này). Lấy `finalPrice` làm mặc định thì ở nhánh voucher
    // AT_LEAST_ONE_REQUIRED + PERCENT_ORDER/FIXED_VALUE, `cart.ts` cố ý đặt
    // `promotionDiscount = 0` và `priceAfterPromotion = giá gốc` nhưng `finalPrice` VẪN trừ
    // khuyến mãi — khách sẽ thấy đơn giá thấp hơn số thu ngân thu.
    const isSamePriceVoucher =
      voucher?.type === VOUCHER_TYPE.SAME_PRICE_PRODUCT &&
      voucher?.voucherProducts?.some((vp) => vp?.product?.slug === productSlug)
    const hasPromotionDiscount = (shown?.promotionDiscount || 0) > 0

    const unitPrice = isCustom
      ? (custom ?? 0)
      : isSamePriceVoucher
        ? (shown?.finalPrice ?? 0)
        : hasPromotionDiscount
          ? (shown?.priceAfterPromotion ?? 0)
          : (detail.variant?.price ?? 0)

    // Giá gốc gạch ngang, cùng điều kiện với màn thu ngân (`payment-page.tsx`): món được giảm
    // (khuyến mãi hoặc voucher đồng giá) và giá niêm yết khác giá đang bán. Món giá tuỳ chỉnh
    // không có giá niêm yết để so.
    const listPrice = detail.variant?.price ?? 0
    const originalUnitPrice =
      !isCustom && (isSamePriceVoucher || hasPromotionDiscount) && listPrice !== unitPrice
        ? listPrice
        : null

    return {
      key: detail.id || detail.slug || `${productSlug}-${index}`,
      name: detail.variant?.product?.name ?? '',
      note: detail.note ?? '',
      quantity: detail.quantity ?? 0,
      unitPrice,
      originalUnitPrice,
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

  // ----- Mã QR -----
  // Chốt chặn, đừng bỏ khi rút gọn: NGUỒN của mã QR đi qua `resolveStaffQrDisplay`, dùng
  // chung với màn thu ngân (`payment-page.tsx`), thay vì tự suy luận `paymentData.qrCode ||
  // payment.qrCode` ở đây. Ảnh QR nằm CHUNG một chỗ cho cả chuyển khoản lẫn xu, và store cố
  // tình KHÔNG xoá `qrCode` khi thu ngân đổi phương thức (xem `staff-qr-display.ts`) — tự
  // suy luận lại ở màn phụ này sẽ lặp lại đúng lỗi mà hàm kia đã sửa: thu ngân vừa đổi từ
  // "QR xu" sang "Chuyển khoản" (hoặc ngược lại) thì màn khách vẫn bày ảnh QR CŨ dưới nhãn
  // MỚI, đưa khách quét nhầm đường (TRE-481). `resolveStaffQrDisplay` tự lo luôn hai chốt
  // chặn còn lại: khớp `payment.paymentMethod` với phương thức đang chọn, và mã chỉ hợp lệ
  // khi `payment.amount` bằng `subtotal` (đơn bị sửa sau lúc dựng mã để lại mã CŨ mang SỐ
  // TIỀN CŨ — mã chết trông y hệt mã sống, khách vẫn quét được và trả sai số).
  const staffQrDisplay =
    mode === 'payment'
      ? resolveStaffQrDisplay({
          order: paymentOrder,
          paymentMethod: paymentData?.paymentMethod,
          pointPaymentType: paymentData?.pointPaymentType,
          storeQrCode: paymentData?.qrCode,
        })
      : { qrCode: '', variant: null }
  const qrCode = staffQrDisplay.qrCode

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
      discountLines: buildDiscountLines(totals),
      deliveryFee,
      grandTotal,
      hasCustomPriceItems,
    },
    qr: {
      code: qrCode,
      kind:
        staffQrDisplay.variant ??
        (paymentData?.paymentMethod === PaymentMethod.POINT ? 'point' : 'bank-transfer'),
      awaiting:
        mode === 'payment' &&
        (paymentData?.paymentMethod === PaymentMethod.BANK_TRANSFER ||
          (paymentData?.paymentMethod === PaymentMethod.POINT &&
            paymentData?.pointPaymentType === PointPaymentType.QR)) &&
        !qrCode,
      createdAt: paymentOrder?.createdAt ?? null,
    },
    cash,
    masked,
  }
}
