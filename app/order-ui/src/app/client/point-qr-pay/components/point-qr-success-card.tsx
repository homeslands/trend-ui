import moment from 'moment'
import { CheckCircle2, CoinsIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui'
import { IPointPaymentQr } from '@/types'
import { formatCurrency } from '@/utils'

/**
 * - `own-order`: người trả là chủ đơn → được xem chi tiết đơn.
 * - `paid-for-other`: trả hộ đơn của người khác → không có quyền xem đơn, chỉ hiện biên nhận.
 * - `processing`: xu đã trừ nhưng chưa xác nhận được đơn (quá thời gian / thiếu mã đơn).
 */
export type PointQrSuccessKind = 'own-order' | 'paid-for-other' | 'processing'

interface PointQrSuccessCardProps {
  kind: PointQrSuccessKind
  qr: IPointPaymentQr
  balance?: number
  onViewOrder: () => void
  onViewCoinHistory: () => void
  onBackToMenu: () => void
}

const NOTE_KEY: Record<PointQrSuccessKind, string> = {
  'own-order': 'pointQrPay.ownOrderNote',
  'paid-for-other': 'pointQrPay.paidForOtherNote',
  processing: 'pointQrPay.processingNote',
}

export default function PointQrSuccessCard({
  kind,
  qr,
  balance,
  onViewOrder,
  onViewCoinHistory,
  onBackToMenu,
}: PointQrSuccessCardProps) {
  const { t } = useTranslation('pointQrPay')

  const rows: Array<{ label: string; value: string; testId?: string }> = [
    ...(qr.orderSlug ? [{ label: t('pointQrPay.orderCode'), value: qr.orderSlug }] : []),
    ...(qr.branchName ? [{ label: t('pointQrPay.branch'), value: qr.branchName }] : []),
    { label: t('pointQrPay.paidAt'), value: moment(qr.paidAt ?? undefined).format('HH:mm DD/MM/YYYY') },
    ...(balance != null
      ? [{ label: t('pointQrPay.balanceAfter'), value: formatCurrency(balance, ''), testId: 'point-qr-balance-after' }]
      : []),
  ]

  return (
    <div data-testid="point-qr-success" className="flex flex-col gap-5 p-6 rounded-xl border bg-background">
      <div className="flex flex-col gap-2 items-center text-center">
        <CheckCircle2 className="w-12 h-12 text-green-600" />
        <p className="text-lg font-semibold">
          {kind === 'processing' ? t('pointQrPay.processingTitle') : t('pointQrPay.successTitle')}
        </p>
        <span data-testid="point-qr-paid-amount" className="flex gap-2 items-center text-2xl font-bold text-primary">
          -{formatCurrency(qr.amount, '')}
          <CoinsIcon className="w-5 h-5" />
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

      <p data-testid="point-qr-success-note" className="p-3 text-sm text-center rounded-lg bg-muted text-muted-foreground">
        {t(NOTE_KEY[kind])}
      </p>

      <div className="flex flex-col gap-2">
        {kind === 'own-order' && <Button onClick={onViewOrder}>{t('pointQrPay.viewOrder')}</Button>}
        <Button variant={kind === 'own-order' ? 'outline' : 'default'} onClick={onViewCoinHistory}>
          {t('pointQrPay.viewCoinHistory')}
        </Button>
        <Button variant="ghost" onClick={onBackToMenu}>{t('pointQrPay.backToMenu')}</Button>
      </div>
    </div>
  )
}
