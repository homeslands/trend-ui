import { useState } from 'react'
import { Link, useLocation, useNavigate, useNavigationType } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Bell, ChevronLeft } from 'lucide-react'

import { ROUTE } from '@/constants'
import { getAccountSection } from '../account-sections'

/**
 * Thanh trên của khu Tài khoản khi chưa tới bố cục desktop.
 * Tổng quan: tiêu đề + chuông. Trang con: "‹ Tài khoản" (về /profile; vừa từ đó tới thì lùi lịch sử) + tên mục ở giữa.
 * Dính đỉnh dưới 768px (không có header app); từ 768px header desktop ở trên nên không dính.
 */
export function AccountMobileTopBar({ unreadCount }: { unreadCount: number }) {
  const { t } = useTranslation(['profile'])
  const { pathname } = useLocation()
  const path = pathname.replace(/\/+$/, '')
  const section = getAccountSection(path)
  // trang con sâu hơn mục (vd. chi tiết đơn) → quay về mục đó
  const isDetail = !!section && path !== section.route
  const backTo = isDetail && section ? section.route : ROUTE.CLIENT_PROFILE

  // nhớ trang trước trong khu Tài khoản (thanh này ở yên khi chuyển trang con)
  const [track, setTrack] = useState<{ path: string; previous: string | null }>({ path, previous: null })
  if (track.path !== path) setTrack({ path, previous: track.path })
  const navigate = useNavigate()
  const navigationType = useNavigationType()
  // vừa đi tới từ đúng trang đích → lùi lịch sử thay vì thêm trang mới,
  // để nút back của điện thoại không quay lại trang con vừa rời
  const canGoBack = navigationType === 'PUSH' && track.previous === backTo

  return (
    <div
      data-testid="account-top-bar"
      className="sticky top-0 z-20 -mx-4 grid min-h-[52px] grid-cols-[1fr_auto_1fr] items-center gap-2 border-b bg-background px-4 pt-[env(safe-area-inset-top)] md:static md:mx-0 md:rounded-xl md:border md:pt-0"
    >
      {section ? (
        <>
          <Link
            to={backTo}
            onClick={(e) => {
              if (!canGoBack) return
              e.preventDefault()
              navigate(-1)
            }}
            className="inline-flex items-center gap-0.5 justify-self-start whitespace-nowrap rounded-md py-1 pr-1 font-semibold text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <ChevronLeft className="h-5 w-5" aria-hidden="true" />
            {isDetail ? t(section.labelKey) : t('profile.account.title')}
          </Link>
          {/* cột giữa riêng: tên mục dài thì cắt "…" chứ không đè lên nút quay lại */}
          <h1 className="min-w-0 truncate text-center text-[15px] font-bold">
            {isDetail ? t('profile.account.orderDetail.title') : t(section.labelKey)}
          </h1>
          <span aria-hidden="true" />
        </>
      ) : (
        <>
          <h1 className="col-span-2 text-base font-bold">{t('profile.account.title')}</h1>
          <Link
            to={ROUTE.CLIENT_PROFILE_NOTIFICATIONS}
            aria-label={t('profile.account.menu.notifications')}
            // từ 768px header của app đã có chuông → không hiện chuông thứ hai
            className="relative justify-self-end rounded-md p-2 md:hidden text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <Bell className="h-5 w-5" aria-hidden="true" />
            {unreadCount > 0 && (
              <span className="absolute right-0.5 top-0.5 min-w-[18px] rounded-full bg-primary px-1 text-center text-[11px] font-bold leading-[18px] tabular-nums text-primary-foreground">
                {unreadCount > 9 ? '9+' : unreadCount}
              </span>
            )}
          </Link>
        </>
      )}
    </div>
  )
}
