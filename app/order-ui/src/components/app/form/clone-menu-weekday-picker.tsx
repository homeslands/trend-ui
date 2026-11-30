import moment from 'moment'
import { useTranslation } from 'react-i18next'
import { Check } from 'lucide-react'

import { cn } from '@/lib/utils'
import { IMenu } from '@/types'
import { countMenuProducts, getTemplateWeekdayState } from '@/utils'

const WEEKDAYS = [0, 1, 2, 3, 4, 5, 6]

interface ICloneMenuWeekdayPickerProps {
  selected: number[]
  templates: IMenu[]
  disabled?: boolean
  getTargetDate: (dayIndex: number) => string
  onToggle: (dayIndex: number) => void
  onOpenTemplate: (template: IMenu) => void
}

// Chế độ thực đơn mẫu: chỉ tạo cho thứ chưa có mẫu; thứ đã có mẫu khoá + link sửa
export function CloneMenuWeekdayPicker({
  selected,
  templates,
  disabled,
  getTargetDate,
  onToggle,
  onOpenTemplate,
}: ICloneMenuWeekdayPickerProps) {
  const { t } = useTranslation(['menu', 'common'])
  const states = WEEKDAYS.map((dayIndex) => ({
    dayIndex,
    name: t(`dayOfWeek.${dayIndex}`, { ns: 'common' }),
    ...getTemplateWeekdayState(dayIndex, templates),
  }))

  if (states.every((s) => s.state === 'locked')) {
    return (
      <p className="rounded-lg border border-dashed p-3 text-[13px] text-muted-foreground">
        {t('menu.cloneAllWeekdaysTaken')}
      </p>
    )
  }

  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
      {states.map((s) => {
        if (s.state === 'locked') {
          return (
            <div
              key={s.dayIndex}
              aria-disabled="true"
              className="flex min-h-[60px] min-w-0 flex-col gap-0.5 rounded-lg border-[1.5px] border-dashed bg-muted px-3 py-2.5"
            >
              <span className="text-sm font-semibold text-muted-foreground">
                {s.name}
              </span>
              <span className="text-xs text-muted-foreground">
                {t('menu.cloneWeekdayLocked', {
                  count: countMenuProducts(s.template),
                })}
              </span>
              <button
                type="button"
                disabled={disabled}
                onClick={() => onOpenTemplate(s.template)}
                className="mt-0.5 self-start rounded-sm text-left text-xs font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:no-underline disabled:opacity-50"
              >
                {t('menu.cloneWeekdayEditTemplate', { day: s.name })}
              </button>
            </div>
          )
        }
        const isSelected = selected.includes(s.dayIndex)
        return (
          <button
            key={s.dayIndex}
            type="button"
            aria-pressed={isSelected}
            disabled={disabled}
            onClick={() => onToggle(s.dayIndex)}
            className={cn(
              'flex min-h-[60px] min-w-0 items-start justify-between gap-2 rounded-lg border-[1.5px] px-3 py-2.5 text-left transition-colors',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background',
              'disabled:cursor-not-allowed disabled:opacity-50',
              isSelected
                ? 'border-primary bg-primary/10'
                : 'border-border hover:border-primary/50',
            )}
          >
            <span className="flex min-w-0 flex-col gap-0.5">
              <span className="text-sm font-semibold">{s.name}</span>
              <span className="text-xs text-muted-foreground">
                {t('menu.cloneWeekdayCreate', {
                  date: moment(getTargetDate(s.dayIndex)).format('DD/MM'),
                })}
              </span>
            </span>
            {isSelected && (
              <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
            )}
          </button>
        )
      })}
    </div>
  )
}
