import { Link, useLocation } from 'react-router-dom'
import { useTranslation } from 'react-i18next'

import { LogoutDialog } from '@/components/app/dialog'
import { ROUTE } from '@/constants'
import { cn } from '@/lib/utils'
import { ACCOUNT_SECTIONS, type AccountSectionId } from '../account-sections'

/** Mục đang xem; `/profile` trên desktop hiển thị Thông tin cá nhân nên tính là `info` */
const useCurrentSectionId = (): AccountSectionId | undefined => {
  const { pathname } = useLocation()
  const path = pathname.replace(/\/+$/, '')
  if (path === ROUTE.CLIENT_PROFILE) return 'info'
  return ACCOUNT_SECTIONS.find((s) => path === s.route || path.startsWith(`${s.route}/`))?.id
}

/** Menu dọc của khu Tài khoản (desktop): 6 mục + Đăng xuất */
export function AccountNav({ unreadCount }: { unreadCount: number }) {
  const { t } = useTranslation(['profile'])
  const current = useCurrentSectionId()

  return (
    <nav aria-label={t('profile.account.title')} className="flex flex-col p-1.5">
      {ACCOUNT_SECTIONS.map(({ id, route, labelKey, icon: Icon }) => {
        const isCurrent = current === id
        return (
          <Link
            key={id}
            to={route}
            aria-current={isCurrent ? 'page' : undefined}
            className={cn(
              'flex items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
              isCurrent ? 'bg-primary/10 font-semibold text-primary' : 'hover:bg-muted',
            )}
          >
            <Icon className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
            <span className="flex-1">{t(labelKey)}</span>
            {id === 'notifications' && unreadCount > 0 && (
              <span className="rounded-full bg-primary px-1.5 text-xs font-bold tabular-nums text-primary-foreground">
                {unreadCount > 99 ? '99+' : unreadCount}
              </span>
            )}
          </Link>
        )
      })}
      <div className="my-1.5 ml-11 mr-1 border-t" />
      <div className="text-destructive [&_button]:justify-start [&_button]:px-3 [&_button:hover]:bg-destructive/10 [&_button:hover]:text-destructive [&_button]:text-destructive">
        <LogoutDialog />
      </div>
    </nav>
  )
}
