import { useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'

import CustomerOrderTabsContent from '@/components/app/tabscontent/customer-order.tabscontent'
import { CustomerGiftCardOrderTabsContent } from '@/components/app/tabscontent/customer-gift-card-order-tabs-content'
import { AccountPageHeader } from '@/components/app/account'
import { cn } from '@/lib/utils'

type OrderKind = 'food' | 'gift-card'

/** Mục Đơn hàng: nút gạt Đơn món / Đơn thẻ quà (nhớ trên URL `?kind=`) */
export default function CustomerOrderTabs() {
  const { t } = useTranslation('profile')
  const [searchParams, setSearchParams] = useSearchParams()
  const kind: OrderKind = searchParams.get('kind') === 'gift-card' ? 'gift-card' : 'food'

  const setKind = (next: OrderKind) => {
    if (next === kind) return
    setSearchParams(
      (prev) => {
        const p = new URLSearchParams()
        // đổi loại đơn: bỏ lọc / trang của loại cũ
        if (next === 'gift-card') p.set('kind', 'gift-card')
        const tab = prev.get('tab')
        if (tab) p.set('tab', tab)
        return p
      },
      { replace: true },
    )
  }

  return (
    <div className="flex flex-col gap-3">
      <AccountPageHeader title={t('profile.account.menu.history')} description={t('profile.account.orders.description')} />
      <div role="group" aria-label={t('profile.account.menu.history')} className="inline-flex self-start overflow-hidden rounded-lg border">
        {(['food', 'gift-card'] as const).map((k) => (
          <button
            key={k}
            type="button"
            aria-pressed={kind === k}
            onClick={() => setKind(k)}
            className={cn(
              'px-3.5 py-1.5 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary',
              kind === k ? 'bg-foreground text-background' : 'bg-card hover:bg-muted',
            )}
          >
            {t(k === 'food' ? 'profile.account.orders.kindFood' : 'profile.account.orders.kindGiftCard')}
          </button>
        ))}
      </div>
      {kind === 'food' ? <CustomerOrderTabsContent /> : <CustomerGiftCardOrderTabsContent />}
    </div>
  )
}
