import { CoinsIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui'
import { ButtonLoading } from '@/components/app/loading'
import { PointPaymentQrStatus } from '@/constants'
import { IPointPaymentQr } from '@/types'
import { formatCurrency } from '@/utils'

interface PointQrPreviewCardProps {
  qr: IPointPaymentQr
  balance?: number
  isPaying: boolean
  onPay: () => void
  onRescan: () => void
}

export default function PointQrPreviewCard({ qr, balance, isPaying, onPay, onRescan }: PointQrPreviewCardProps) {
  const { t } = useTranslation('pointQrPay')
  const isPayable = qr.status === PointPaymentQrStatus.INITIATE
  const remaining = balance != null ? balance - qr.amount : undefined

  const rows: Array<{ label: string; value: string; testId?: string }> = [
    { label: t('pointQrPay.orderCode'), value: qr.orderSlug },
    ...(qr.branchName ? [{ label: t('pointQrPay.branch'), value: qr.branchName }] : []),
    ...(balance != null ? [{ label: t('pointQrPay.balance'), value: formatCurrency(balance, '') }] : []),
    ...(remaining != null
      ? [{ label: t('pointQrPay.remaining'), value: formatCurrency(remaining, ''), testId: 'point-qr-remaining' }]
      : []),
  ]

  return (
    <div className="flex flex-col gap-5 p-6 rounded-xl border bg-background">
      <div className="flex flex-col gap-1 items-center">
        <span className="text-sm text-muted-foreground">{t('pointQrPay.amount')}</span>
        <span data-testid="point-qr-amount" className="flex gap-2 items-center text-3xl font-bold text-primary">
          {formatCurrency(qr.amount, '')}
          <CoinsIcon className="w-6 h-6" />
        </span>
      </div>

      <dl className="flex flex-col gap-2 text-sm">
        {rows.map((row) => (
          <div key={row.label} className="flex justify-between gap-4">
            <dt className="text-muted-foreground">{row.label}</dt>
            <dd data-testid={row.testId} className="font-medium text-right break-all">{row.value}</dd>
          </div>
        ))}
      </dl>

      {!isPayable ? (
        <>
          <p className="text-center font-medium text-destructive">
            {qr.status === PointPaymentQrStatus.COMPLETED
              ? t('pointQrPay.statusCompleted')
              : t('pointQrPay.statusCancelled')}
          </p>
          <Button variant="outline" onClick={onRescan}>{t('pointQrPay.rescan')}</Button>
        </>
      ) : (
        <>
          {remaining != null && remaining < 0 && (
            <p className="text-sm text-center text-orange-600">{t('pointQrPay.insufficientWarning')}</p>
          )}
          <Button disabled={isPaying} onClick={onPay}>
            {isPaying && <ButtonLoading />}
            {t('pointQrPay.confirmPay')}
          </Button>
        </>
      )}
    </div>
  )
}
