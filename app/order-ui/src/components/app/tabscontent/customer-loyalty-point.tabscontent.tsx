import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import moment from 'moment'
import { Star } from 'lucide-react'

import { Button } from '@/components/ui'
import {
  AccountPageHeader,
  AccountSection,
  EmptyState,
  FilterBar,
  FilterChips,
  ListSkeleton,
  PeriodFilter,
  SummaryStats,
  TransactionGroup,
  TransactionRow,
} from '@/components/app/account'
import { PointConversionRule } from '@/components/app/card'
import { LoyaltyPointDetailHistoryDialog } from '@/components/app/dialog'
import { LoyaltyPointHistoryType } from '@/constants'
import { BALANCE_MASK, useHideBalance, useMyLoyaltyPointHistory, useMyLoyaltyPoints } from '@/hooks'
import { useUserStore } from '@/stores'
import { ILoyaltyPointHistory } from '@/types'
import { detectPeriod, formatPoints, getPeriodRange, groupByMonth } from '@/utils'

type TypeFilter = 'all' | LoyaltyPointHistoryType
const TYPES: TypeFilter[] = [
  'all',
  LoyaltyPointHistoryType.ADD,
  LoyaltyPointHistoryType.USE,
  LoyaltyPointHistoryType.REFUND,
  LoyaltyPointHistoryType.RESERVE,
]
const ALL_TYPES = TYPES.filter((t) => t !== 'all') as LoyaltyPointHistoryType[]
// cộng điểm: tích / hoàn; trừ điểm: dùng / giữ chỗ
const isGain = (type: string) => type === LoyaltyPointHistoryType.ADD || type === LoyaltyPointHistoryType.REFUND

/** Điểm tích luỹ: số điểm hiện có + lịch sử theo tháng; lọc thời gian và loại (URL, độc lập nhau) */
export function CustomerLoyaltyPointTabsContent() {
  const { t } = useTranslation(['profile'])
  const { t: tLoyalty } = useTranslation(['loyaltyPoint'])
  const { userInfo } = useUserStore()
  const [searchParams, setSearchParams] = useSearchParams()
  const [detail, setDetail] = useState<ILoyaltyPointHistory | null>(null)

  // URL cũ có thể mang giờ (YYYY-MM-DD HH:mm:ss) — chỉ lấy phần ngày
  const defaultRange = getPeriodRange('30d')
  const range = {
    fromDate: searchParams.get('fromDate')?.slice(0, 10) || defaultRange.fromDate,
    toDate: searchParams.get('toDate')?.slice(0, 10) || defaultRange.toDate,
  }
  const period = detectPeriod(range)
  const rawType = searchParams.get('type')
  const type: TypeFilter = (TYPES as string[]).includes(rawType ?? '') ? (rawType as TypeFilter) : 'all'
  const page = Number(searchParams.get('page')) || 1

  const update = (changes: Record<string, string | null>) =>
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        for (const [k, v] of Object.entries(changes)) {
          if (v === null) next.delete(k)
          else next.set(k, v)
        }
        return next
      },
      { replace: true },
    )

  // Bước 9.7 (7.8): điểm và lịch sử điểm của chính khách đọc từ shared-user
  // (người dùng lấy từ JWT); route theo slug của trend là route xem hộ cho nhân viên.
  const { data: totalData } = useMyLoyaltyPoints(!!userInfo)
  const { data, isLoading } = useMyLoyaltyPointHistory({
    page,
    size: 10,
    sort: 'DESC',
    hasPaging: true,
    types: type === 'all' ? ALL_TYPES : [type],
    fromDate: `${range.fromDate} 00:00:00`,
    toDate: `${range.toDate} 23:59:59`,
  })
  const items = data?.items ?? []
  const totalPages = data?.totalPages ?? 0
  const typeLabel = (v: TypeFilter) => (v === 'all' ? t('profile.account.common.all') : tLoyalty(`loyaltyPoint.${v}`))
  const [hidden] = useHideBalance()
  // "1 point", "2 points": đơn vị theo số ít / số nhiều
  const amountText = (value: number) =>
    t('profile.account.wallet.pointCount', { count: Math.abs(value), amount: formatPoints(Math.abs(value)) })

  return (
    <div className="flex flex-col gap-3">
      <AccountPageHeader title={t('profile.account.menu.loyaltyPoint')} description={t('profile.account.points.description')} />

      <SummaryStats
        items={[
          {
            label: t('profile.account.points.balance'),
            // cùng nút "Ẩn số dư" với khối ví
            value: hidden ? BALANCE_MASK : totalData?.totalPoints === undefined ? '—' : formatPoints(totalData.totalPoints),
          },
        ]}
        note={<PointConversionRule />}
      />

      <FilterBar
        period={
          <PeriodFilter
            period={period}
            range={range}
            onChange={(_, r) => update({ fromDate: r.fromDate, toDate: r.toDate, page: '1' })}
          />
        }
      >
        <FilterChips
          inline
          ariaLabel={t('profile.points.type')}
          value={type}
          onChange={(v) => update({ type: v === 'all' ? null : v, page: '1' })}
          options={TYPES.map((v) => ({ value: v, label: typeLabel(v) }))}
        />
      </FilterBar>

      <AccountSection>
        {isLoading ? (
          <ListSkeleton />
        ) : items.length === 0 ? (
          <EmptyState icon={<Star className="h-5 w-5" />} title={t('profile.account.points.empty')} hint={t('profile.account.common.emptyPeriodHint')} />
        ) : (
          <>
            {groupByMonth(items, (h) => h.date || h.createdAt).map((group) => (
              <TransactionGroup key={group.key} label={t('profile.account.month', { month: group.month })}>
                {group.items.map((h) => (
                  <TransactionRow
                    key={h.id || h.slug}
                    icon={isGain(h.type) ? 'in' : 'out'}
                    title={`${typeLabel(h.type as TypeFilter)}${h.orderSlug ? ` · ${h.orderSlug}` : ''}`}
                    subtitle={moment(h.date || h.createdAt).format('HH:mm DD/MM/YYYY')}
                    amount={amountText(h.points)}
                    positive={isGain(h.type)}
                    meta={t('profile.account.points.left', { points: formatPoints(h.lastPoints) })}
                    onClick={() => setDetail(h)}
                  />
                ))}
              </TransactionGroup>
            ))}
            {totalPages > 1 && (
              <div className="divider-inset flex items-center justify-between gap-3 px-4 py-2.5 text-sm text-muted-foreground">
                <span className="tabular-nums">{t('profile.account.orders.page', { page, total: totalPages })}</span>
                <span className="flex gap-2">
                  <Button type="button" size="sm" variant="outline" disabled={page <= 1} onClick={() => update({ page: String(page - 1) })}>
                    {t('profile.account.orders.prev')}
                  </Button>
                  <Button type="button" size="sm" variant="outline" disabled={page >= totalPages} onClick={() => update({ page: String(page + 1) })}>
                    {t('profile.account.orders.next')}
                  </Button>
                </span>
              </div>
            )}
          </>
        )}
      </AccountSection>

      <LoyaltyPointDetailHistoryDialog
        key={detail?.id}
        isOpen={!!detail}
        onOpenChange={(open) => !open && setDetail(null)}
        onCloseSheet={() => setDetail(null)}
        history={detail}
      />
    </div>
  )
}
