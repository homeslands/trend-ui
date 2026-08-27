import { useEffect, useRef } from 'react'

import { useOrderFlowStore } from '@/stores'

/**
 * Xoá `paymentData` khi thu ngân rời màn thanh toán mà đơn chưa trả xong.
 *
 * Thiếu bước này thì `paymentData` và `currentStep: PAYMENT` nằm lại localStorage, và
 * màn hình phụ tiếp tục hiển thị QR, món, tên/SĐT/địa chỉ của đơn đó vô thời hạn —
 * khách kế tiếp ngồi xuống là đọc được (TRE-476).
 *
 * Các luồng trả thành công đều đã gọi `clearPaymentData()` trước khi điều hướng, nên
 * tới lúc unmount `paymentData` đã là null và hook không làm gì thêm.
 *
 * StrictMode ở dev chạy effect theo cặp mount → unmount → mount trên cùng một instance
 * (ref được giữ nguyên). Đếm số lần mount rồi kiểm tra lại ở macrotask kế tiếp là cách
 * phân biệt lần unmount giả đó với lần rời trang thật.
 *
 * Ngoài unmount còn phải bắt `pagehide`: đóng tab, thoát trình duyệt hay crash đều không
 * chạy cleanup của effect, mà đó chính là kịch bản để lại PII của khách trên màn hình phụ
 * lâu nhất. Đánh đổi đã cân nhắc: `pagehide` cũng bắn khi reload, nên reload màn thanh toán
 * sẽ mất `qrCode`, `transactionId`, `qrToken` đang cache. `qrCode` lấy lại được từ
 * `orderData?.payment?.qrCode` ở lần render kế tiếp; hai token của thẻ tích điểm thì không,
 * thu ngân phải quét lại thẻ. Đây đúng là đánh đổi đã chấp nhận cho luồng bấm back, và vẫn
 * tốt hơn việc treo thông tin cá nhân của khách trên một màn hình quay ra ngoài quầy.
 */
export function useClearPaymentDataOnLeave() {
  const mountCountRef = useRef(0)
  const sessionOrderSlugRef = useRef<string | undefined>(undefined)
  const paymentOrderSlug = useOrderFlowStore(
    (state) => state.paymentData?.orderSlug,
  )

  // Ghi lại đơn của phiên đang mở sau mỗi lần render. Cả hai đường dọn dẹp đều chạy khi
  // component không còn render nữa, nên đây là mốc "đơn nào thuộc về phiên này".
  useEffect(() => {
    sessionOrderSlugRef.current = paymentOrderSlug
  })

  useEffect(() => {
    mountCountRef.current += 1
    const mountId = mountCountRef.current

    // Chỉ dọn khi phiên đang nằm trong store vẫn là phiên của chính lần mở này. Sau khi
    // unmount, màn thanh toán của đơn khác có thể đã kịp `initializePayment` trước lúc
    // macrotask chạy — bộ đếm mount không thấy được vì đó là instance khác.
    const clearIfSessionStillOurs = () => {
      const { paymentData } = useOrderFlowStore.getState()
      if (!paymentData) return
      if (paymentData.orderSlug !== sessionOrderSlugRef.current) return

      useOrderFlowStore.getState().clearPaymentData()
    }

    window.addEventListener('pagehide', clearIfSessionStillOurs)

    return () => {
      window.removeEventListener('pagehide', clearIfSessionStillOurs)

      setTimeout(() => {
        // Component đã mount lại → đây là chu kỳ kiểm tra của StrictMode, không phải rời trang.
        if (mountCountRef.current !== mountId) return

        clearIfSessionStillOurs()
      }, 0)
    }
  }, [])
}
