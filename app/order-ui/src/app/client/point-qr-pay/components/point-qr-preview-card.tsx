import { Info, TriangleAlert } from 'lucide-react'
import { Trans, useTranslation } from 'react-i18next'

import { Button } from '@/components/ui'
import { ButtonLoading } from '@/components/app/loading'
import { PointPaymentQrStatus } from '@/constants'
import { cn } from '@/lib'
import { IPointPaymentQr } from '@/types'
import { formatCurrency } from '@/utils'

interface PointQrPreviewCardProps {
  qr: IPointPaymentQr
  balance?: number
  isPaying: boolean
  onPay: () => void
  onRescan: () => void
}

interface DetailRow {
  label: string
  value: string
  hint?: string
  testId?: string
  isNegative?: boolean
}

export default function PointQrPreviewCard({ qr, balance, isPaying, onPay, onRescan }: PointQrPreviewCardProps) {
  const { t } = useTranslation('pointQrPay')
  const isPayable = qr.status === PointPaymentQrStatus.INITIATE
  const remaining = balance != null ? balance - qr.amount : undefined
  const isInsufficient = remaining != null && remaining < 0
  // formatCurrency ép số âm về 0 — tự giữ dấu để "số dư sau khi trả" không báo 0 khi thực ra thiếu xu
  const formatCoins = (value: number) =>
    `${value < 0 ? '-' : ''}${formatCurrency(Math.abs(value), '').trim()} ${t('pointQrPay.coinUnit')}`

  const rows: DetailRow[] = [
    { label: t('pointQrPay.store'), value: t('pointQrPay.storeName') },
    ...(qr.branchName ? [{ label: t('pointQrPay.branch'), value: qr.branchName }] : []),
    { label: t('pointQrPay.orderCode'), value: qr.orderSlug },
    {
      label: t('pointQrPay.payFrom'),
      value: t('pointQrPay.coinWallet'),
      hint: balance != null ? `${t('pointQrPay.balance')} ${formatCoins(balance)}` : undefined,
    },
    ...(remaining != null
      ? [{
        label: t('pointQrPay.remaining'),
        value: formatCoins(remaining),
        testId: 'point-qr-remaining',
        isNegative: isInsufficient,
      }]
      : []),
  ]

  return (
    <div className="flex flex-col flex-1 gap-4">
      {/* overflow-hidden cắt đôi 2 lỗ tròn ở đường xé vé, để chúng lộ đúng màu nền trang */}
      <div className="overflow-hidden rounded-3xl shadow-sm bg-background">
        <div className="flex gap-3 items-start px-5 py-4 bg-primary/10">
          <Info className="mt-0.5 w-5 h-5 shrink-0 text-primary" />
          <p className="text-sm text-muted-foreground">
            <Trans
              t={t}
              i18nKey="pointQrPay.reviewHint"
              components={{ strong: <strong className="font-semibold text-foreground" /> }}
            />
          </p>
        </div>

        <dl className="flex flex-col gap-4 px-5 py-5 text-sm">
          {rows.map((row) => (
            <div key={row.label} className="flex gap-4 justify-between">
              <dt className="shrink-0 text-muted-foreground">{row.label}</dt>
              <dd className="flex flex-col items-end text-right">
                <span
                  data-testid={row.testId}
                  className={cn('font-semibold [overflow-wrap:anywhere]', row.isNegative && 'text-destructive')}
                >
                  {row.value}
                </span>
                {row.hint && <span className="text-xs text-muted-foreground">{row.hint}</span>}
              </dd>
            </div>
          ))}
        </dl>

        <div className="relative h-6">
          <span className="absolute -left-3 top-0 w-6 h-6 rounded-full bg-muted-foreground/10" />
          <span className="absolute inset-x-5 top-1/2 border-t-2 border-dashed" />
          <span className="absolute -right-3 top-0 w-6 h-6 rounded-full bg-muted-foreground/10" />
        </div>

        <div className="flex gap-4 justify-between items-center px-5 pt-3 pb-6">
          <span className="text-sm text-muted-foreground">{t('pointQrPay.amount')}</span>
          <span className="flex gap-1 items-baseline text-primary">
            <span data-testid="point-qr-amount" className="text-4xl font-extrabold">
              {formatCurrency(qr.amount, '')}
            </span>
            <span className="text-sm font-semibold">{t('pointQrPay.coinUnit')}</span>
          </span>
        </div>
      </div>

      <div className="flex gap-3 items-start p-4 text-sm rounded-2xl border bg-background">
        <TriangleAlert className="mt-0.5 w-5 h-5 shrink-0 text-primary" />
        <p>{t('pointQrPay.antiScamWarning')}</p>
      </div>

      <p className="px-1 text-sm text-muted-foreground">{t('pointQrPay.loyaltyNote')}</p>

      {/*
        Dính đáy, chừa chỗ cho BottomBarStatic trên mobile (xem cart-actions.tsx). Nền phải
        đục để nội dung cuộn qua không lộ sau nút; nền trang là lớp muted-foreground/10 trong
        suốt phủ trên background nên xếp đúng 2 lớp đó cho trùng màu. -mx/px bù padding container.
      */}
      <div className="flex sticky bottom-[calc(5rem+env(safe-area-inset-bottom))] z-10 flex-col gap-2 -mx-4 px-4 pt-3 pb-4 mt-auto bg-background bg-[linear-gradient(hsl(var(--muted-foreground)/0.1),hsl(var(--muted-foreground)/0.1))] md:bottom-0 md:pb-[calc(1rem+env(safe-area-inset-bottom))] lg:-mx-8 lg:px-8">
        {!isPayable ? (
          <>
            <p className="font-medium text-center text-destructive">
              {qr.status === PointPaymentQrStatus.COMPLETED
                ? t('pointQrPay.statusCompleted')
                : t('pointQrPay.statusCancelled')}
            </p>
            <Button variant="outline" className="h-14 text-base rounded-2xl" onClick={onRescan}>
              {t('pointQrPay.rescan')}
            </Button>
          </>
        ) : (
          <>
            {isInsufficient && (
              <p className="text-sm text-center text-destructive">{t('pointQrPay.insufficientWarning')}</p>
            )}
            <Button
              disabled={isPaying || isInsufficient}
              className="h-14 text-base font-semibold rounded-2xl"
              onClick={onPay}
            >
              {isPaying && <ButtonLoading />}
              {t('pointQrPay.confirmPay')}
            </Button>
          </>
        )}
      </div>
    </div>
  )
}
