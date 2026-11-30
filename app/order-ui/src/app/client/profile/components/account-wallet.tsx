import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Coins, EyeIcon, EyeOffIcon, Gift, Star, type LucideIcon } from 'lucide-react'

import { ROUTE } from '@/constants'
import { useAccountWallet, useHideBalance } from '@/hooks'
import { useUserStore } from '@/stores'
import { cn } from '@/lib/utils'
import { formatPoints } from '@/utils'

const MASK = '••••••'
const PENDING = '—'

const display = (value: number | undefined, hidden: boolean) =>
  hidden ? MASK : value === undefined ? PENDING : formatPoints(value)

interface WalletItem {
  key: 'coin' | 'points' | 'giftCards'
  to: string
  icon: LucideIcon
  value: string | null
}

/**
 * Khối "Ví": Xu · Điểm · Thẻ quà. `rows` (cột trái desktop) xếp dọc, nhãn trái — số phải;
 * `tiles` (tổng quan mobile) 3 ô ngang. Số không bao giờ bị cắt.
 */
export function AccountWallet({ layout }: { layout: 'rows' | 'tiles' }) {
  const { t } = useTranslation(['profile'])
  const { userInfo } = useUserStore()
  const { coin, points, giftCards } = useAccountWallet(userInfo?.slug)
  const [hidden, toggleHidden] = useHideBalance()

  const items: WalletItem[] = [
    { key: 'coin', to: ROUTE.CLIENT_PROFILE_COIN, icon: Coins, value: display(coin, hidden) },
    { key: 'points', to: ROUTE.CLIENT_PROFILE_LOYALTY_POINT, icon: Star, value: display(points, hidden) },
    {
      key: 'giftCards',
      to: ROUTE.CLIENT_PROFILE_GIFT_CARD,
      icon: Gift,
      value: giftCards === undefined ? null : t('profile.account.wallet.giftCardCount', { count: giftCards }),
    },
  ]
  const rows = layout === 'rows'

  return (
    <div className="divider-inset">
      <div className={cn(rows ? 'flex flex-col' : 'grid grid-cols-3')}>
        {items.map(({ key, to, icon: Icon, value }, index) => (
          <Link
            key={key}
            to={to}
            className={cn(
              'flex min-w-0 transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary',
              rows
                ? 'items-center justify-between gap-3 px-4 py-2.5'
                : 'flex-col gap-0.5 px-3 py-2.5',
              index > 0 && (rows ? 'divider-inset [--divider-inset:40px]' : 'border-l'),
            )}
          >
            <span
              className={cn(
                'text-muted-foreground',
                rows ? 'inline-flex items-center gap-2 text-sm' : 'text-xs',
              )}
            >
              {rows && <Icon className="h-4 w-4" aria-hidden="true" />}
              {t(`profile.account.wallet.${key}`)}
            </span>
            {value !== null && (
              <span
                className={cn(
                  'font-bold tabular-nums',
                  // ô hẹp (320px): số dài xuống dòng thay vì tràn sang ô bên cạnh
                  rows ? 'whitespace-nowrap text-[15px]' : 'text-sm [overflow-wrap:anywhere] sm:text-[15px]',
                )}
              >
                {value}
              </span>
            )}
          </Link>
        ))}
      </div>
      <div className="divider-inset flex items-center justify-between py-1 pl-4 pr-2 text-xs text-muted-foreground">
        <span>{t('profile.account.wallet.title')}</span>
        <button
          type="button"
          onClick={toggleHidden}
          aria-label={t(hidden ? 'profile.account.wallet.show' : 'profile.account.wallet.hide')}
          className="rounded-md p-1.5 transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          {hidden ? <EyeIcon className="h-4 w-4" /> : <EyeOffIcon className="h-4 w-4" />}
        </button>
      </div>
    </div>
  )
}
