import { useTranslation } from 'react-i18next'

import { useThemeStore } from '@/stores'
import { OrderTypeEnum } from '@/types'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui'
import { useAvailableOrderTypes } from '@/hooks'

export default function OrderTypeSelect() {
  const { t } = useTranslation('menu')
  const { getTheme } = useThemeStore()
  const { orderTypes, selectedType, selectOrderType } = useAvailableOrderTypes()

  return (
    <Select value={selectedType?.value} onValueChange={(value) => selectOrderType(value as OrderTypeEnum)}>
      <SelectTrigger className="w-full bg-white dark:bg-black">
        <SelectValue placeholder={t('menu.selectOrderType')} />
      </SelectTrigger>
      <SelectContent className={getTheme() === 'dark' ? 'bg-black text-white' : 'bg-white text-black'}>
        {orderTypes.map((type) => (
          <SelectItem
            key={type.value}
            value={type.value}
          >
            {type.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
