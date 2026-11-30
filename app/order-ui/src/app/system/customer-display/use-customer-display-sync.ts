import { useEffect } from 'react'

import {
  useCustomerDisplaySignalStore,
  useOrderFlowStore,
  usePaymentMethodStore,
} from '@/stores'

/** Khoá localStorage của các store màn hình phụ đọc (xem `persist({ name })`). */
const ORDER_FLOW_STORAGE_KEY = 'order-flow-store'
const PAYMENT_METHOD_STORAGE_KEY = 'payment-storage'
const REVEAL_STORAGE_KEY = 'customer-display-signal'

/**
 * Đồng bộ màn hình phụ với cửa sổ thu ngân qua sự kiện `storage`.
 *
 * Zustand `persist` chỉ hydrate đúng một lần lúc khởi tạo store, nên cửa sổ này phải tự
 * nạp lại mỗi khi cửa sổ kia ghi localStorage.
 *
 * `event.key === null` là khi ai đó gọi `localStorage.clear()` — xảy ra lúc đăng xuất
 * (`src/app/App.tsx`) và khi error boundary reset app. Bỏ qua trường hợp này thì màn hình
 * phụ treo lại đơn cuối của ca trước kèm tên/SĐT/địa chỉ khách (TRE-476). Ở đây phải
 * `clearAllData()` chứ không `rehydrate()`: localStorage đã trống nên rehydrate không có
 * gì để đọc và state trong bộ nhớ sẽ nằm nguyên.
 */
export function useCustomerDisplaySync() {
  useEffect(() => {
    const handleStorage = (event: StorageEvent) => {
      if (event.key === null) {
        useOrderFlowStore.getState().clearAllData()
        usePaymentMethodStore.getState().clearStore()
        useCustomerDisplaySignalStore.getState().hide()
        return
      }

      if (event.key === ORDER_FLOW_STORAGE_KEY) {
        void useOrderFlowStore.persist.rehydrate()
      }

      if (event.key === PAYMENT_METHOD_STORAGE_KEY) {
        void usePaymentMethodStore.persist.rehydrate()
      }

      // Thu ngân bấm "soát thông tin" ở cửa sổ kia — đây là cách tín hiệu đó tới màn phụ.
      if (event.key === REVEAL_STORAGE_KEY) {
        void useCustomerDisplaySignalStore.persist.rehydrate()
      }
    }

    window.addEventListener('storage', handleStorage)
    return () => window.removeEventListener('storage', handleStorage)
  }, [])
}
