import { QrCode, UserCheck } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui'
import { PointPaymentType } from '@/constants'

interface PointPaymentTypeOptionsProps {
  value?: PointPaymentType
  disabled?: boolean
  onChange: (type: PointPaymentType) => void
}

/**
 * Hai cách trả bằng xu. Dùng nút bật/tắt thay vì RadioGroup lồng nhau: RadioGroup
 * cha (chọn phương thức) sẽ nuốt phím mũi tên và value của RadioGroup con.
 */
export default function PointPaymentTypeOptions({ value, disabled, onChange }: PointPaymentTypeOptionsProps) {
  const { t } = useTranslation('menu')

  const options = [
    { type: PointPaymentType.SELF, icon: UserCheck, label: t('paymentMethod.pointPaymentTypeSelf') },
    { type: PointPaymentType.QR, icon: QrCode, label: t('paymentMethod.pointPaymentTypeQr') },
  ]

  return (
    <div className="flex flex-wrap gap-2">
      {options.map(({ type, icon: Icon, label }) => (
        <Button
          key={type}
          type="button"
          size="sm"
          variant={value === type ? 'default' : 'outline'}
          aria-pressed={value === type}
          disabled={disabled}
          onClick={() => onChange(type)}
        >
          <Icon className="w-4 h-4" />
          {label}
        </Button>
      ))}
    </div>
  )
}
