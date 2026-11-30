import { useEffect } from 'react'

import { useOrderFlowStore } from '@/stores'
import type { PaymentMethod } from '@/constants'

/**
 * Đồng bộ phương thức thanh toán đang hiển thị (đã suy ra từ voucher/pending method)
 * vào store, để màn hình phụ của khách (đọc thẳng `paymentData.paymentMethod`) không
 * lệch với màn hình thu ngân.
 *
 * Trang thanh toán khởi tạo `paymentData` trước khi đơn tải xong (fallback
 * BANK_TRANSFER). Khi đơn về có voucher giới hạn phương thức, `paymentMethod` được
 * suy ra lại ngay (qua `useMemo`), nhưng store thì không tự đổi theo cho tới khi thu
 * ngân bấm vào radio — nếu voucher chỉ cho CASH, màn hình phụ vẫn kẹt ở trạng thái QR
 * "đang chờ" vì `paymentData.paymentMethod !== CASH` (TRE-479).
 *
 * Không đồng bộ khi đang có `pendingPaymentMethod`: lúc đó cashier vừa bấm chọn method
 * khác trong lúc voucher đang được validate/remove, và `updatePaymentMethod` thật sự
 * (với `transactionId`/`qrToken` mới) sẽ do luồng đó gọi khi xác thực xong — đồng bộ ở
 * đây sẽ đua với nó.
 */
export function useSyncPaymentMethodToStore(
  slug: string | null,
  paymentMethod: PaymentMethod | undefined,
  pendingPaymentMethod: PaymentMethod | undefined,
): void {
  const paymentData = useOrderFlowStore((state) => state.paymentData)
  const updatePaymentMethod = useOrderFlowStore((state) => state.updatePaymentMethod)

  useEffect(() => {
    if (!slug) return
    if (!paymentMethod) return
    if (pendingPaymentMethod !== undefined) return
    if (!paymentData) return
    if (paymentData.orderSlug !== slug) return
    if (paymentData.paymentMethod === paymentMethod) return

    updatePaymentMethod(paymentMethod, paymentData.transactionId, paymentData.qrToken)
  }, [slug, paymentMethod, pendingPaymentMethod, paymentData, updatePaymentMethod])
}
