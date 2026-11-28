import { useCallback, useSyncExternalStore } from 'react'
import { useQuery } from '@tanstack/react-query'

import { getUserGiftCards } from '@/api'
import { GiftCardUsageStatus } from '@/constants'
import { useGetMyBalance } from '@/hooks/use-balance'
import { useMyLoyaltyPoints } from '@/hooks/use-loyalty-point'

/** Số thẻ quà của khách (`total` của danh sách, lấy 1 dòng); không truyền `status` = mọi thẻ */
export const useGiftCardCount = (
  customerSlug?: string,
  status?: GiftCardUsageStatus,
  enabled = true,
): number | undefined => {
  const filter = status && status !== GiftCardUsageStatus.ALL ? status : undefined
  const { data } = useQuery({
    queryKey: ['userGiftCards', 'count', filter ?? 'all', customerSlug],
    queryFn: () => getUserGiftCards({ customerSlug, ...(filter ? { status: filter } : {}), page: 1, size: 1 }),
    enabled: enabled && !!customerSlug,
    // số phụ: lỗi thì chỉ bỏ con số, không bật toast lỗi
    meta: { ignoreGlobalError: true },
  })
  const total = data?.result?.total
  return typeof total === 'number' ? total : undefined
}

/** Số thẻ quà còn dùng được (khối "Ví") */
export const useAvailableGiftCardCount = (customerSlug?: string): number | undefined =>
  useGiftCardCount(customerSlug, GiftCardUsageStatus.AVAILABLE)

/** Số dư hiển thị ở khối "Ví" của khu Tài khoản */
export const useAccountWallet = (userSlug?: string) => {
  // Bước 9.7 (7.8): ví và điểm của chính khách đọc từ shared-user (người dùng
  // lấy từ JWT); GET {trend}/balance và /accumulated-point/user/:slug/points là
  // route xem hộ cho nhân viên. `userSlug` vẫn dùng cho số thẻ quà (trend).
  const { data: balanceData } = useGetMyBalance(!!userSlug)
  const { data: pointsData } = useMyLoyaltyPoints(!!userSlug)
  const giftCards = useAvailableGiftCardCount(userSlug)
  // chưa có dữ liệu → undefined (giao diện hiện "—"), không hiện "0 xu" giả
  return {
    coin: balanceData?.result?.points as number | undefined,
    points: pointsData?.totalPoints as number | undefined,
    giftCards,
  }
}

/** Chuỗi thay số khi khách bật "Ẩn số dư" */
export const BALANCE_MASK = '••••••'

const HIDE_BALANCE_KEY = 'profile-hide-balance'

const readHidden = (): boolean => {
  try {
    return localStorage.getItem(HIDE_BALANCE_KEY) === 'true'
  } catch {
    return false
  }
}

// Một trạng thái chung cho cả màn hình (khối ví và các dòng menu cùng ẩn / hiện)
let hiddenState = false
const listeners = new Set<() => void>()

const getHidden = (): boolean => {
  // chưa ai theo dõi (lần đầu / đã rời trang) → đọc lại từ localStorage
  if (listeners.size === 0) hiddenState = readHidden()
  return hiddenState
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** Ẩn / hiện số dư; dùng chung mọi nơi trên màn hình, nhớ trong localStorage (bị chặn thì chỉ trong phiên) */
export const useHideBalance = (): [boolean, () => void] => {
  const hidden = useSyncExternalStore(subscribe, getHidden, getHidden)
  const toggle = useCallback(() => {
    hiddenState = !getHidden()
    try {
      localStorage.setItem(HIDE_BALANCE_KEY, String(hiddenState))
    } catch {
      // trình duyệt chặn lưu: chỉ giữ trong phiên
    }
    listeners.forEach((listener) => listener())
  }, [])
  return [hidden, toggle]
}
