import { create } from 'zustand'
import { persist, createJSONStorage } from 'zustand/middleware'

/** Màn hình phụ tự che lại sau chừng này. */
export const REVEAL_DURATION_MS = 10_000

/** Màn "đã thanh toán" đứng chừng này rồi tự nhường chỗ cho logo. */
export const PAID_OVERLAY_MS = 5_000

export interface ICustomerDisplaySignalStore {
  /** Mốc epoch ms mà màn hình phụ được phép hiện đầy đủ tới đó. `null` = đang che. */
  revealUntil: number | null
  /** Mốc epoch ms mà màn "đã thanh toán" hiện tới đó. `null` = không hiện. */
  paidUntil: number | null
  reveal: () => void
  signalPaid: () => void
  hide: () => void
}

/**
 * Kênh tín hiệu tạm thời từ cửa sổ thu ngân sang cửa sổ màn hình phụ.
 *
 * Hai tín hiệu, cùng một dạng — "hiện X tới mốc Y":
 *
 * `paidUntil` — báo đơn đã trả xong để màn phụ hiện lời cảm ơn. Trước đây màn phụ tự
 * phát hiện bằng cách poll mỗi 2 giây, nhưng màn thu ngân dọn `paymentData` chỉ 200ms
 * sau khi thấy `PAID`, nên polling bên này gần như không bao giờ kịp — khoảnh khắc quan
 * trọng nhất với khách lại là thứ hầu như không chạy. Để bên trả tiền chủ động báo thì
 * không còn cuộc đua nào, và nó chạy cho MỌI phương thức, kể cả tiền mặt và điểm vốn
 * xong tức thì nên chưa bao giờ có màn cảm ơn.
 *
 * `revealUntil` — cho thu ngân hé thông tin cá nhân của khách trong ít giây.
 *
 * Bài toán: ở bước thanh toán màn hình phụ che số điện thoại và ẩn địa chỉ, vì nó quay ra
 * quầy và người xếp hàng phía sau đọc được. Nhưng che thì khách không soát được — mà lỗi
 * hay gặp nhất lại đúng là nhân viên nghe khách đọc rồi gõ sai số nhà hoặc số điện thoại.
 * Che và soát loại trừ nhau trên cùng một màn hình cùng một lúc, nên lối ra là tách theo
 * thời gian: mặc định che, thu ngân bấm thì hé đúng một nhịp ngắn rồi tự che lại.
 *
 * Đây là store RIÊNG chứ không phải một trường thêm vào `order-flow-store`: nó là trạng
 * thái hiển thị tạm thời, không thuộc dữ liệu đơn hàng, và `order-flow-store` đang giữ
 * phần logic thanh toán nhạy cảm nhất của nhánh này — không đáng chạm vào vì một cờ UI.
 *
 * Persist là kênh truyền tin giữa hai cửa sổ: cửa sổ thu ngân ghi, sự kiện `storage` đánh
 * thức cửa sổ màn phụ, `useCustomerDisplaySync` nạp lại (xem hook đó).
 *
 * Lưu MỐC KẾT THÚC chứ không lưu cờ bật/tắt: nếu lưu cờ thì cửa sổ nào chịu trách nhiệm
 * tắt nó? Cửa sổ thu ngân có thể bị đóng giữa chừng và cờ kẹt ở trạng thái bật vĩnh viễn.
 * Một mốc thời gian thì tự hết hạn, không cần ai dọn.
 */
export const useCustomerDisplaySignalStore =
  create<ICustomerDisplaySignalStore>()(
    persist(
      (set) => ({
        revealUntil: null,
        paidUntil: null,
        reveal: () => set({ revealUntil: Date.now() + REVEAL_DURATION_MS }),
        signalPaid: () => set({ paidUntil: Date.now() + PAID_OVERLAY_MS }),
        hide: () => set({ revealUntil: null, paidUntil: null }),
      }),
      {
        name: 'customer-display-signal',
        storage: createJSONStorage(() => localStorage),
      },
    ),
  )
