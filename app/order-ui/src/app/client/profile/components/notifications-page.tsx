import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Bell, CheckCheck } from 'lucide-react'

import { Button, Skeleton } from '@/components/ui'
import { DESKTOP_ACCOUNT_QUERY, useCustomerNotifications, useMediaQuery } from '@/hooks'
import { cn } from '@/lib/utils'
import {
  buildNotificationMessage,
  buildNotificationTitle,
  formatNotificationTime,
  getCustomerNotificationTarget,
} from '@/utils'
import type { INotification } from '@/types'

/** `/profile/notifications`: thông báo của khách; bấm → đánh dấu đã đọc + mở đơn liên quan */
export default function NotificationsPage() {
  const { t } = useTranslation(['profile'])
  const { t: tNotification } = useTranslation(['notification'])
  const navigate = useNavigate()
  const isDesktop = useMediaQuery(DESKTOP_ACCOUNT_QUERY)
  const { notifications, unreadCount, isLoading, markRead, markAllRead } = useCustomerNotifications()

  const handleOpen = (n: INotification) => {
    if (!n.isRead) markRead(n.slug)
    const target = getCustomerNotificationTarget(n)
    if (target) navigate(target)
  }

  const markAllButton = (
    <Button
      type="button"
      variant="outline"
      size="sm"
      className="gap-1.5"
      disabled={unreadCount === 0}
      onClick={() => markAllRead()}
    >
      <CheckCheck className="h-4 w-4" aria-hidden="true" />
      {t('profile.account.notifications.markAllRead')}
    </Button>
  )

  return (
    <div className="flex flex-col gap-3">
      {isDesktop ? (
        <div className="flex flex-wrap items-end gap-x-4 gap-y-2">
          <div className="flex-1">
            <h2 className="text-xl font-semibold">{t('profile.account.menu.notifications')}</h2>
            <p className="text-sm text-muted-foreground">
              {unreadCount > 0
                ? t('profile.account.unreadCount', { count: unreadCount })
                : t('profile.account.notifications.allRead')}
            </p>
          </div>
          {markAllButton}
        </div>
      ) : (
        <div className="flex justify-end">{markAllButton}</div>
      )}

      <section className="overflow-hidden rounded-xl border bg-card">
        {isLoading ? (
          <div aria-busy="true" className="flex flex-col">
            {Array.from({ length: 3 }, (_, i) => (
              <div key={i} className="divider-inset flex gap-3 px-4 py-3 [--divider-inset:36px]">
                <Skeleton className="mt-1.5 h-2 w-2 rounded-full" />
                <div className="flex flex-1 flex-col gap-2">
                  <Skeleton className="h-4 w-3/5" />
                  <Skeleton className="h-3 w-2/5" />
                </div>
              </div>
            ))}
          </div>
        ) : notifications.length === 0 ? (
          <div className="flex flex-col items-center gap-2 px-6 py-10 text-center">
            <span className="grid h-12 w-12 place-items-center rounded-full bg-muted text-muted-foreground">
              <Bell className="h-5 w-5" aria-hidden="true" />
            </span>
            <b>{t('profile.account.notifications.empty')}</b>
            <span className="max-w-[34ch] text-sm text-muted-foreground">
              {t('profile.account.notifications.emptyHint')}
            </span>
          </div>
        ) : (
          <ul className="flex flex-col">
            {notifications.map((n) => (
              <li key={n.slug} className="divider-inset [--divider-inset:36px]">
                <button
                  type="button"
                  onClick={() => handleOpen(n)}
                  className="flex w-full gap-3 px-4 py-3 text-left transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary"
                >
                  <span
                    aria-hidden="true"
                    data-unread={!n.isRead}
                    className={cn('mt-1.5 h-2 w-2 shrink-0 rounded-full', !n.isRead && 'bg-primary')}
                  />
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className={cn('break-words', n.isRead ? 'text-muted-foreground' : 'font-semibold')}>
                      {buildNotificationTitle(tNotification, n)}
                    </span>
                    <span className="break-words text-sm text-muted-foreground">
                      {buildNotificationMessage(tNotification, n)}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {formatNotificationTime(tNotification, n.createdAt)}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
