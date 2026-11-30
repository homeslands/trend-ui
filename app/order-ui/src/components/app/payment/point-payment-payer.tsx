import moment from 'moment'
import { useTranslation } from 'react-i18next'

import { IPayment } from '@/types'

interface PointPaymentPayerProps {
  payment: IPayment | undefined | null
  /** Slug chủ đơn, để biết đơn được trả hộ hay chủ đơn tự trả. */
  ownerSlug?: string
}

/**
 * Ai đã quét QR trả xu cho đơn. Đơn trả bằng QR xu có thể do người khác trả hộ, nên chỉ
 * hiện "Xu" là thiếu — chủ đơn không biết ai đã trả (TRE-481).
 */
export default function PointPaymentPayer({ payment, ownerSlug }: PointPaymentPayerProps) {
  const { t } = useTranslation('menu')
  const payer = payment?.pointPaymentQr?.paidBy
  if (!payer) return null

  const name = `${payer.firstName ?? ''} ${payer.lastName ?? ''}`.trim() || payer.phonenumber
  const paidAt = payment?.pointPaymentQr?.paidAt
  const isPaidByOther = !!ownerSlug && payer.slug !== ownerSlug

  return (
    <div className="flex flex-col gap-1 text-muted-foreground">
      <div className="flex flex-wrap gap-2 items-center">
        <span>{t('paymentMethod.payer')}:</span>
        <span data-testid="point-payment-payer-name" className="font-medium text-foreground">{name}</span>
        {isPaidByOther && (
          <span className="px-3 py-0.5 text-xs rounded-full bg-green-500 text-white">
            {t('paymentMethod.paidByOther')}
          </span>
        )}
      </div>
      <span>{t('paymentMethod.phoneNumber')}: {payer.phonenumber}</span>
      {paidAt && (
        <span data-testid="point-payment-paid-at">
          {t('paymentMethod.paidAt')}: {moment(paidAt).format('HH:mm DD/MM/YYYY')}
        </span>
      )}
    </div>
  )
}
