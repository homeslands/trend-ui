import moment from 'moment'
import { useTranslation } from 'react-i18next'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { DayContentProps } from 'react-day-picker'
import { vi as viLocale, enUS } from 'date-fns/locale'

import { buttonVariants, Calendar } from '@/components/ui'
import { cn } from '@/lib/utils'
import { CloneDateStatus, toDateKey } from '@/utils'

interface ICloneMenuDateCalendarProps {
  today: string
  selectedDates: string[]
  isAtMax: boolean
  getStatus: (date: string) => CloneDateStatus
  getBlockedReason: (date: string) => string | undefined
  onChange: (dates: string[]) => void
  /** Đang gửi / đang tạo: khoá mọi ngày */
  disabled?: boolean
  /** Tháng đang xem (do cha giữ để không mất khi đổi bước) */
  month?: Date
  onMonthChange?: (month: Date) => void
}

// Lịch chọn nhiều ngày: ô to full chiều ngang, mỗi trạng thái một kiểu rõ ràng
export function CloneMenuDateCalendar({
  today,
  selectedDates,
  isAtMax,
  getStatus,
  getBlockedReason,
  onChange,
  disabled = false,
  month,
  onMonthChange,
}: ICloneMenuDateCalendarProps) {
  const { t, i18n } = useTranslation(['menu'])
  const todayDate = moment(today).toDate()

  const isBlocked = (day: Date) => {
    const key = toDateKey(day)
    return key >= today && getStatus(key) === 'blocked'
  }

  const DayContent = ({ date }: DayContentProps) => {
    const key = toDateKey(date)
    let title: string | undefined
    if (isBlocked(date)) title = getBlockedReason(key)
    else if (key >= today && getStatus(key) === 'overwrite')
      title = t('menu.cloneHasMenuHint')
    return <span title={title}>{date.getDate()}</span>
  }

  return (
    <Calendar
      mode="multiple"
      locale={i18n.language === 'en' ? enUS : viLocale}
      weekStartsOn={1}
      // ô "hôm nay" theo giờ server VN, không theo đồng hồ máy
      today={todayDate}
      fromMonth={todayDate}
      month={month ?? todayDate}
      onMonthChange={onMonthChange}
      showOutsideDays={false}
      selected={selectedDates.map((d) => moment(d).toDate())}
      onSelect={(days) =>
        onChange(
          (days ?? [])
            .filter((d) => !isBlocked(d))
            .map((d) => toDateKey(d))
            .sort(),
        )
      }
      disabled={(day) => {
        if (disabled) return true
        const key = toDateKey(day)
        if (key < today) return true
        return isAtMax && !selectedDates.includes(key) && !isBlocked(day)
      }}
      modifiers={{
        hasMenu: (day) =>
          toDateKey(day) >= today && getStatus(toDateKey(day)) === 'overwrite',
        blocked: isBlocked,
      }}
      modifiersClassNames={{
        hasMenu: 'border border-dashed border-primary',
        blocked:
          'cursor-not-allowed text-muted-foreground line-through opacity-50 hover:bg-transparent hover:text-muted-foreground',
      }}
      className="w-full p-0"
      classNames={{
        months: 'w-full',
        month: 'w-full space-y-3',
        caption: 'relative flex items-center justify-center pt-1',
        caption_label: 'text-sm font-medium capitalize',
        nav_button: cn(
          buttonVariants({ variant: 'outline' }),
          'h-8 w-8 bg-transparent p-0',
        ),
        table: 'w-full border-collapse',
        head_row: 'grid grid-cols-7',
        head_cell: 'py-1 text-center text-xs font-normal text-muted-foreground',
        row: 'mt-1 grid grid-cols-7 gap-1',
        cell: 'relative p-0 text-center text-sm',
        day: cn(
          buttonVariants({ variant: 'ghost' }),
          'h-10 w-full p-0 font-normal',
        ),
        day_today: 'font-semibold underline underline-offset-4',
        day_selected:
          'bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground focus:bg-primary focus:text-primary-foreground',
        day_disabled:
          'cursor-not-allowed text-muted-foreground opacity-40 hover:bg-transparent',
      }}
      components={{
        IconLeft: () => <ChevronLeft className="h-4 w-4" />,
        IconRight: () => <ChevronRight className="h-4 w-4" />,
        DayContent,
      }}
    />
  )
}

// Chú thích dùng đúng kiểu ô của lịch để người dùng đối chiếu được
/** `showHasMenu` false: chế độ "Bắt đầu trống" (ngày đã có thực đơn bị khoá) */
export function CloneMenuCalendarLegend({
  showHasMenu = true,
}: {
  showHasMenu?: boolean
}) {
  const { t } = useTranslation(['menu'])
  const swatch = 'inline-block h-4 w-4 shrink-0 rounded-sm'
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-2 text-xs text-muted-foreground">
      <span className="flex items-center gap-1.5">
        <span className={cn(swatch, 'bg-primary')} />
        {t('menu.cloneLegendSelected')}
      </span>
      {showHasMenu && (
        <span className="flex items-center gap-1.5">
          <span
            className={cn(swatch, 'border border-dashed border-primary')}
          />
          {t('menu.cloneLegendHasMenu')}
        </span>
      )}
      <span className="flex items-center gap-1.5">
        <span
          className={cn(
            swatch,
            'flex items-center justify-center text-[10px] leading-none line-through opacity-50',
          )}
        >
          9
        </span>
        {t('menu.cloneLegendBlocked')}
      </span>
    </div>
  )
}
