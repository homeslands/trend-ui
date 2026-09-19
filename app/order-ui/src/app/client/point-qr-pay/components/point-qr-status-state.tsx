import { useTranslation } from 'react-i18next'

interface PointQrStatusStateProps {
  variant: 'loading' | 'confirming'
}

export default function PointQrStatusState({ variant }: PointQrStatusStateProps) {
  const { t } = useTranslation('pointQrPay')

  return (
    <div className="flex flex-col gap-4 items-center p-6 text-center rounded-xl border bg-background">
      <div className="w-10 h-10 rounded-full border-b-2 animate-spin border-primary" />
      <p className="text-muted-foreground">
        {variant === 'confirming' ? t('pointQrPay.confirming') : t('pointQrPay.loading')}
      </p>
    </div>
  )
}
