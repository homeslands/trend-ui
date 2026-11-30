import { useTranslation } from 'react-i18next'
import { CalendarDays, Repeat } from 'lucide-react'

import { ChoiceCardGroup, IChoiceCardOption } from '@/components/app/radio'
import { CloneStepHeading } from './step-heading'

export type CloneMenuType = 'dated' | 'template'

interface ICloneMenuTypeStepProps {
  value: CloneMenuType
  onChange: (value: CloneMenuType) => void
  disabled?: boolean
}

/** Bước Loại: thực đơn theo ngày hay mẫu hằng tuần. */
export function CloneMenuTypeStep({
  value,
  onChange,
  disabled = false,
}: ICloneMenuTypeStepProps) {
  const { t } = useTranslation(['menu'])

  const options: IChoiceCardOption<CloneMenuType>[] = [
    {
      value: 'dated',
      icon: <CalendarDays />,
      title: t('menu.cloneTypeDated'),
      description: t('menu.cloneTypeDatedDescription'),
      hint: t('menu.wizardTypeDatedExample'),
    },
    {
      value: 'template',
      icon: <Repeat />,
      title: t('menu.cloneTypeTemplate'),
      description: t('menu.cloneTypeTemplateDescription'),
      hint: t('menu.wizardTypeTemplateExample'),
    },
  ]

  return (
    <section
      aria-labelledby="clone-menu-step-type"
      className="flex flex-col gap-4"
    >
      <CloneStepHeading
        id="clone-menu-step-type"
        title={t('menu.wizardTypeTitle')}
        description={t('menu.wizardTypeHint')}
      />
      <ChoiceCardGroup
        value={value}
        onChange={onChange}
        options={options}
        ariaLabel={t('menu.wizardTypeTitle')}
        disabled={disabled}
      />
    </section>
  )
}
