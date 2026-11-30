import { AlertCircle } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui'
import { getErrorMessageKey } from '@/utils'

interface PointQrErrorStateProps {
  /** Mã lỗi nghiệp vụ BE; ưu tiên hơn `messageKey`. */
  errorCode?: number
  /** Key dịch đầy đủ (vd `pointQrPay.customerOnly`) khi lỗi không đến từ BE. */
  messageKey?: string
  onRescan?: () => void
  onViewCoinHistory?: () => void
}

export default function PointQrErrorState({
  errorCode,
  messageKey,
  onRescan,
  onViewCoinHistory,
}: PointQrErrorStateProps) {
  const { t } = useTranslation(['pointQrPay', 'toast'])
  const toastKey = getErrorMessageKey(errorCode)
  const message = toastKey
    ? t(toastKey, { ns: 'toast' })
    : messageKey
      ? t(messageKey)
      : t('toast.requestFailed', { ns: 'toast' })

  return (
    <div data-testid="point-qr-error" className="flex flex-col gap-4 items-center p-6 text-center rounded-xl border bg-background">
      <AlertCircle className="w-12 h-12 text-destructive" />
      <p className="font-medium">{message}</p>
      {onViewCoinHistory && <Button onClick={onViewCoinHistory}>{t('pointQrPay.viewCoinHistory')}</Button>}
      {onRescan && (
        <Button variant={onViewCoinHistory ? 'outline' : 'default'} onClick={onRescan}>
          {t('pointQrPay.rescan')}
        </Button>
      )}
    </div>
  )
}
