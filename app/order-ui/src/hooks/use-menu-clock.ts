import { useEffect, useState } from 'react'
import moment from 'moment'

import { serverNow } from '@/utils/server-clock'

// Giờ Việt Nam (UTC+07:00, không có giờ mùa hè)
const VN_UTC_OFFSET_MINUTES = 420
const TICK_MS = 60_000
// BE tự tạo thực đơn theo ngày lúc 1:00 sáng
const AUTO_CREATE_HOUR = 1

export interface IMenuClock {
  /** Ngày hôm nay theo giờ VN của server, YYYY-MM-DD */
  today: string
  /** Đã qua 1:00 sáng hôm nay (giờ VN) — giờ BE tự tạo thực đơn */
  autoCreatePassed: boolean
}

const readMenuClock = (): IMenuClock => {
  const now = moment(serverNow()).utcOffset(VN_UTC_OFFSET_MINUTES)
  return {
    today: now.format('YYYY-MM-DD'),
    autoCreatePassed: now.hours() >= AUTO_CREATE_HOUR,
  }
}

/**
 * "Hôm nay" và mốc 1:00 sáng theo giờ server (đã bù lệch giờ máy), múi giờ VN.
 * Tính lại mỗi phút, khi tab hiện lại và khi cửa sổ được focus;
 * chỉ cập nhật state khi giá trị đổi để không render lại mỗi phút.
 */
export function useMenuClock(): IMenuClock {
  const [clock, setClock] = useState(readMenuClock)

  useEffect(() => {
    const update = () =>
      setClock((prev) => {
        const next = readMenuClock()
        return prev.today === next.today &&
          prev.autoCreatePassed === next.autoCreatePassed
          ? prev
          : next
      })
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') update()
    }

    const timer = window.setInterval(update, TICK_MS)
    document.addEventListener('visibilitychange', onVisibilityChange)
    window.addEventListener('focus', update)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisibilityChange)
      window.removeEventListener('focus', update)
    }
  }, [])

  return clock
}
