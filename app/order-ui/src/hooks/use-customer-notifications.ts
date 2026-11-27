import { useCallback, useEffect, useMemo } from 'react'
import { useMutation } from '@tanstack/react-query'

import { updateNotificationStatus } from '@/api'
import { useNotification } from '@/hooks/use-notification'
import { useNotificationStore, useUserStore } from '@/stores'
import { isPrinterFailNotification } from '@/utils'

const MAX_MARK_ALL = 50

/**
 * Thông báo của khách cho khu Tài khoản. Cùng khoá query với chuông trên header
 * (không gọi thêm khi header đã gọi) và cùng store; bỏ thông báo lỗi máy in.
 */
export const useCustomerNotifications = () => {
  const { userInfo } = useUserStore()
  const { data, isLoading } = useNotification({ receiver: userInfo?.slug || '', page: 1, size: 50 })
  const all = useNotificationStore((state) => state.notifications)
  const hydrateFromApi = useNotificationStore((state) => state.hydrateFromApi)
  const markAsRead = useNotificationStore((state) => state.markAsRead)
  const markAllAsRead = useNotificationStore((state) => state.markAllAsRead)
  // lỗi đánh dấu đã đọc không chặn việc mở đơn và không bật toast
  const { mutate: updateStatus, mutateAsync: updateStatusAsync } = useMutation({
    mutationFn: (slug: string) => updateNotificationStatus(slug),
    meta: { ignoreGlobalError: true },
  })

  useEffect(() => {
    const items = data?.pages.flatMap((page) => page?.result?.items ?? [])
    if (!items || items.length === 0) return
    // cache có thể cũ hơn thao tác vừa làm: đã đọc ở máy thì giữ là đã đọc (đọc rồi không thành chưa đọc)
    const readHere = new Set(
      useNotificationStore.getState().notifications.filter((n) => n.isRead).map((n) => n.slug),
    )
    hydrateFromApi(items.map((n) => (!n.isRead && readHere.has(n.slug) ? { ...n, isRead: true } : n)))
  }, [data, hydrateFromApi])

  const notifications = useMemo(
    () => all.filter((n) => !isPrinterFailNotification(n.message)),
    [all],
  )
  const unreadCount = useMemo(() => notifications.filter((n) => !n.isRead).length, [notifications])

  const markRead = useCallback(
    (slug: string) => {
      markAsRead(slug)
      updateStatus(slug)
    },
    [markAsRead, updateStatus],
  )

  const markAllRead = useCallback(async () => {
    const unread = notifications.filter((n) => !n.isRead).slice(0, MAX_MARK_ALL)
    markAllAsRead()
    await Promise.allSettled(unread.map((n) => updateStatusAsync(n.slug)))
  }, [notifications, markAllAsRead, updateStatusAsync])

  return { notifications, unreadCount, isLoading, markRead, markAllRead }
}
