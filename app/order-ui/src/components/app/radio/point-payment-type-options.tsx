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
    // Lưới 2 cột: hai nút rộng bằng nhau, thẳng hàng với lưới ô phương thức phía trên.
    // Nhãn dài thì xuống dòng trong nút thay vì làm nút phình ra lệch nhau.
    <div className="grid grid-cols-2 gap-2">
      {options.map(({ type, icon: Icon, label }) => (
        <Button
          key={type}
          type="button"
          size="sm"
          className="px-2 py-1.5 w-full h-auto whitespace-normal min-h-9"
          variant={value === type ? 'default' : 'outline'}
          aria-pressed={value === type}
          disabled={disabled}
          onClick={() => onChange(type)}
        >
          <Icon className="w-4 h-4 shrink-0" />
          {label}
        </Button>
      ))}
    </div>
  )
}
