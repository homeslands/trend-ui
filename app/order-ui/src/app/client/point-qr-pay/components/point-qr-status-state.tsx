import { CheckCircle2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui'

interface PointQrStatusStateProps {
  variant: 'loading' | 'confirming' | 'recorded'
  onBack?: () => void
}

export default function PointQrStatusState({ variant, onBack }: PointQrStatusStateProps) {
  const { t } = useTranslation('pointQrPay')

  if (variant === 'recorded') {
    return (
      <div className="flex flex-col gap-4 items-center p-6 text-center rounded-xl border bg-background">
        <CheckCircle2 className="w-12 h-12 text-green-600" />
        <p className="font-medium">{t('pointQrPay.recorded')}</p>
        {onBack && <Button onClick={onBack}>{t('pointQrPay.backToCoin')}</Button>}
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4 items-center p-6 text-center rounded-xl border bg-background">
      <div className="w-10 h-10 rounded-full border-b-2 animate-spin border-primary" />
      <p className="text-muted-foreground">
        {variant === 'confirming' ? t('pointQrPay.confirming') : t('pointQrPay.loading')}
      </p>
    </div>
  )
}
