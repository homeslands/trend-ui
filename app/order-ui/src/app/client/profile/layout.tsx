import { Helmet } from 'react-helmet'
import { useTranslation } from 'react-i18next'
import { Outlet } from 'react-router-dom'

import { DESKTOP_ACCOUNT_QUERY, useCustomerNotifications, useMediaQuery } from '@/hooks'
import { AccountMobileTopBar } from './components/account-mobile-top-bar'
import { AccountNav } from './components/account-nav'
import { AccountProfileCard } from './components/account-profile-card'
import { AccountWallet } from './components/account-wallet'

/**
 * Khung khu Tài khoản.
 * - Desktop (≥ 1024px): cột trái = thẻ hồ sơ + Ví + menu dọc; cột phải = trang con.
 * - Nhỏ hơn: trang tổng quan (`/profile`) → trang con có thanh "‹ Tài khoản".
 */
export default function ProfileLayout() {
  const { t: tHelmet } = useTranslation('helmet')
  const isDesktop = useMediaQuery(DESKTOP_ACCOUNT_QUERY)
  const { unreadCount } = useCustomerNotifications()

  return (
    <div className="container pb-6 mx-auto md:pt-6 lg:py-10">
      <Helmet>
        <meta charSet="utf-8" />
        <title>{tHelmet('helmet.profile.title')}</title>
        <meta name="description" content={tHelmet('helmet.profile.title')} />
      </Helmet>

      {isDesktop ? (
        <div className="grid grid-cols-[17rem_minmax(0,1fr)] items-start gap-6">
          <aside className="sticky top-20 flex flex-col gap-3">
            <div className="overflow-hidden rounded-xl border bg-card">
              <AccountProfileCard />
              <AccountWallet layout="rows" />
            </div>
            <div className="rounded-xl border bg-card">
              <AccountNav unreadCount={unreadCount} />
            </div>
          </aside>
          {/* không dùng <main>: ClientLayout bên ngoài đã có */}
          <div className="flex min-w-0 flex-col gap-6">
            <Outlet />
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <AccountMobileTopBar unreadCount={unreadCount} />
          <Outlet />
        </div>
      )}
    </div>
  )
}
