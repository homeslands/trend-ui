import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import moment from 'moment'
import { Check, Copy, Gift } from 'lucide-react'

import { Button } from '@/components/ui'
import {
  AccountPageHeader,
  AccountSection,
  EmptyState,
  ErrorState,
  FilterChips,
  ListSkeleton,
  StatusPill,
  type PillTone,
} from '@/components/app/account'
import { GiftCardDetailDialog } from '@/components/app/dialog'
import { GiftCardUsageStatus, ROUTE } from '@/constants'
import { useGiftCardCount } from '@/hooks'
import { useGetUserGiftCardsInfinite } from '@/hooks/use-gift-card'
import { useUserStore } from '@/stores'
import type { IGiftCardDetail } from '@/types/gift-card.type'
import { cn } from '@/lib/utils'
import { formatPoints, showToast } from '@/utils'

const STATUS: Record<string, { tone: PillTone; key: string }> = {
  [GiftCardUsageStatus.AVAILABLE]: { tone: 'ok', key: 'statusAvailable' },
  [GiftCardUsageStatus.USED]: { tone: 'mute', key: 'statusUsed' },
  [GiftCardUsageStatus.EXPIRED]: { tone: 'danger', key: 'statusExpired' },
}
const day = (d?: string | null) => (d ? moment(d).format('DD/MM/YYYY') : '')

function GiftCardTile({ card }: { card: IGiftCardDetail }) {
  const { t } = useTranslation(['profile', 'toast'])
  const [copied, setCopied] = useState(false)
  const status = STATUS[card.status] ?? { tone: 'mute' as PillTone, key: 'statusUsed' }
  const usable = card.status === GiftCardUsageStatus.AVAILABLE

  // chỉ chép mã; trình duyệt / app từ chối clipboard thì không báo thành công
  const copy = async (e: React.MouseEvent) => {
    e.stopPropagation()
    try {
      await navigator.clipboard.writeText(card.code)
    } catch {
      return
    }
    setCopied(true)
    showToast(t('toast.copyCodeSuccess', { ns: 'toast' }))
    setTimeout(() => setCopied(false), 2000)
  }

  return (
    // ô thẻ: phần trên là nút mở chi tiết; ô mã + nút sao chép nằm ngoài nút đó (không lồng nút)
    <article
      data-dim={!usable}
      className={cn(
        'flex flex-col gap-2.5 rounded-xl border bg-card p-4 transition-colors hover:border-primary',
        !usable && 'opacity-70',
      )}
    >
      <GiftCardDetailDialog giftCard={card}>
        <button
          type="button"
          className="flex flex-col gap-2.5 rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <span className="flex w-full items-start justify-between gap-2">
            <b className="min-w-0 break-words">{card.cardName || t('profile.giftCard.defaultTitle')}</b>
            <StatusPill tone={status.tone}>{t(`profile.account.giftCards.${status.key}`)}</StatusPill>
          </span>
          <span className="text-xl font-bold tabular-nums">
            {formatPoints(card.cardPoints)}{' '}
            <span className="text-sm font-medium text-muted-foreground">{t('profile.account.wallet.coin').toLowerCase()}</span>
          </span>
        </button>
      </GiftCardDetailDialog>
      {card.code && (
        <div className="flex items-center gap-2 rounded-lg bg-muted py-1.5 pl-3 pr-1.5">
          <span className="min-w-0 flex-1 truncate font-mono text-sm tracking-wider">{card.code}</span>
          <button
            type="button"
            onClick={copy}
            aria-label={t('profile.giftCard.copyCode')}
            className="rounded-md p-1.5 text-muted-foreground hover:bg-background hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            {copied ? <Check className="h-4 w-4 text-primary" /> : <Copy className="h-4 w-4" />}
          </button>
        </div>
      )}
      <div className="flex flex-wrap justify-between gap-x-3 gap-y-1 text-[13px] tabular-nums text-muted-foreground">
        <span>{t('profile.account.giftCards.received', { date: day(card.createdAt) })}</span>
        {card.status === GiftCardUsageStatus.USED && card.usedAt ? (
          <span>{t('profile.account.giftCards.usedOn', { date: day(card.usedAt) })}</span>
        ) : card.expiredAt ? (
          <span>{t('profile.account.giftCards.expires', { date: day(card.expiredAt) })}</span>
        ) : null}
      </div>
    </article>
  )
}

/** Thẻ quà tặng: mặc định chỉ thẻ còn dùng được; mã hiện rõ, sao chép một chạm */
export function CustomerGiftCardTabsContent() {
  const { t } = useTranslation(['profile'])
  const sentinelRef = useRef<HTMLDivElement | null>(null)
  const { giftCards, isLoading, isFetchingNextPage, isError, hasNextPage, fetchNextPage, filters, updateFilters, refetch } =
    useGetUserGiftCardsInfinite({ pageSize: 12, initialStatus: GiftCardUsageStatus.AVAILABLE, allDates: true })

  useEffect(() => {
    const el = sentinelRef.current
    if (!el || !hasNextPage) return
    const observer = new IntersectionObserver((entries) => {
      if (entries[0]?.isIntersecting && !isFetchingNextPage) fetchNextPage()
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [hasNextPage, isFetchingNextPage, fetchNextPage])

  const status = filters?.status ?? GiftCardUsageStatus.AVAILABLE
  const { userInfo } = useUserStore()
  // danh sách "còn dùng được" trống: khách chưa từng có thẻ nào thì mời mua, không báo "không có thẻ dùng được"
  const noUsable = !isLoading && !isError && giftCards.length === 0 && status === GiftCardUsageStatus.AVAILABLE
  const ownedCount = useGiftCardCount(userInfo?.slug, undefined, noUsable)
  const buyButton = (
    <Button asChild className="gap-2">
      <Link to={ROUTE.CLIENT_GIFT_CARD}>
        <Gift className="h-4 w-4" aria-hidden="true" />
        {t('profile.account.giftCards.buy')}
      </Link>
    </Button>
  )

  return (
    <div className="flex flex-col gap-3">
      <AccountPageHeader title={t('profile.account.menu.giftCard')} description={t('profile.account.giftCards.description')} actions={buyButton} />
      <FilterChips
        ariaLabel={t('profile.giftCard.status.label')}
        value={status === GiftCardUsageStatus.AVAILABLE ? GiftCardUsageStatus.AVAILABLE : GiftCardUsageStatus.ALL}
        onChange={(v) => updateFilters({ status: v })}
        options={[
          { value: GiftCardUsageStatus.AVAILABLE, label: t('profile.account.giftCards.usable') },
          { value: GiftCardUsageStatus.ALL, label: t('profile.account.common.all') },
        ]}
      />
      {isLoading ? (
        <AccountSection>
          <ListSkeleton rows={2} />
        </AccountSection>
      ) : isError ? (
        <AccountSection>
          <ErrorState message={t('profile.account.common.loadError')} onRetry={() => refetch()} />
        </AccountSection>
      ) : giftCards.length === 0 ? (
        <AccountSection>
          {status === GiftCardUsageStatus.AVAILABLE && ownedCount !== 0 ? (
            <EmptyState icon={<Gift className="h-5 w-5" />} title={t('profile.account.giftCards.emptyFiltered')} action={buyButton} />
          ) : (
            <EmptyState
              icon={<Gift className="h-5 w-5" />}
              title={t('profile.account.giftCards.empty')}
              hint={t('profile.account.giftCards.emptyHint')}
              action={buyButton}
            />
          )}
        </AccountSection>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-[repeat(auto-fill,minmax(250px,1fr))]">
            {giftCards.map((card) => (
              <GiftCardTile key={card.slug} card={card} />
            ))}
          </div>
          {hasNextPage && <div ref={sentinelRef} className="h-px" aria-hidden="true" />}
          {isFetchingNextPage && <ListSkeleton rows={1} />}
        </>
      )}
    </div>
  )
}
