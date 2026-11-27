import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { ChevronRight, Pencil } from 'lucide-react'

import { PointQrScanButton } from '@/components/app/button'
import { LogoutDialog, UpdateCustomerProfileDialog } from '@/components/app/dialog'
import { CustomerInfoTabsContent } from '@/components/app/tabscontent'
import {
  DESKTOP_ACCOUNT_QUERY,
  useAccountWallet,
  useCustomerNotifications,
  useHideBalance,
  useMediaQuery,
} from '@/hooks'
import { useUserStore } from '@/stores'
import { formatPoints } from '@/utils'
import { ACCOUNT_GROUPS, ACCOUNT_SECTIONS, type AccountSectionId } from '../account-sections'
import { AccountProfileCard } from './account-profile-card'
import { AccountWallet } from './account-wallet'

/** `/profile`: desktop hiển thị Thông tin cá nhân; nhỏ hơn là trang tổng quan đủ mục */
export default function ProfileOverview() {
  const { t } = useTranslation(['profile'])
  const isDesktop = useMediaQuery(DESKTOP_ACCOUNT_QUERY)
  const { userInfo } = useUserStore()
  const { coin, points, giftCards } = useAccountWallet(userInfo?.slug)
  const [hidden] = useHideBalance()
  const { unreadCount } = useCustomerNotifications()

  if (isDesktop) return <CustomerInfoTabsContent />

  // cùng trạng thái ẩn số dư với khối ví; chưa có số thì không hiện phụ đề
  // đơn vị theo số ít / số nhiều ("1 coin", "2 coins")
  const amount = (value: number | undefined, key: string) =>
    value === undefined ? undefined : hidden ? '••••••' : t(key, { count: value, amount: formatPoints(value) })
  const subText: Partial<Record<AccountSectionId, string | undefined>> = {
    coin: amount(coin, 'profile.account.wallet.coinCount'),
    'loyalty-point': amount(points, 'profile.account.wallet.pointCount'),
    ...(giftCards !== undefined && {
      'gift-card': t('profile.account.wallet.giftCardCount', { count: giftCards }),
    }),
    ...(unreadCount > 0 && {
      notifications: t('profile.account.unreadCount', { count: unreadCount }),
    }),
  }

  return (
    <div className="flex flex-col gap-3">
      <section className="overflow-hidden rounded-xl border bg-card">
        <AccountProfileCard
          action={
            <UpdateCustomerProfileDialog
              userProfile={userInfo ?? undefined}
              trigger={
                <button
                  type="button"
                  aria-label={t('profile.account.edit')}
                  className="rounded-md p-2 text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  <Pencil className="h-[18px] w-[18px]" aria-hidden="true" />
                </button>
              }
            />
          }
        />
        <AccountWallet layout="tiles" />
      </section>

      <PointQrScanButton className="h-12 rounded-xl text-[15px] font-semibold" />

      {ACCOUNT_GROUPS.map((group) => (
        <div key={group} className="flex flex-col gap-1.5">
          <h2 id={`account-group-${group}`} className="px-1 text-xs font-semibold text-muted-foreground">
            {t(`profile.account.groups.${group}`)}
          </h2>
          <nav aria-labelledby={`account-group-${group}`} className="overflow-hidden rounded-xl border bg-card">
            {ACCOUNT_SECTIONS.filter((s) => s.group === group).map(({ id, route, labelKey, icon: Icon }) => (
              <Link
                key={id}
                to={route}
                className="divider-inset flex items-center gap-3 px-3.5 py-3 transition-colors [--divider-inset:58px] hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary"
              >
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
                  <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
                </span>
                <span className="flex-1">{t(labelKey)}</span>
                {subText[id] && (
                  <span className="whitespace-nowrap text-sm tabular-nums text-muted-foreground">{subText[id]}</span>
                )}
                <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              </Link>
            ))}
          </nav>
        </div>
      ))}

      <div className="overflow-hidden rounded-xl border bg-card px-1.5 py-1 text-destructive [&_button:hover]:bg-destructive/10 [&_button:hover]:text-destructive [&_button]:text-destructive">
        <LogoutDialog />
      </div>
    </div>
  )
}
