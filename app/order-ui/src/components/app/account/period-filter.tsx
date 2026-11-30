import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import moment from 'moment'
import { ArrowRight, CalendarDays, Check, ChevronDown, ChevronRight } from 'lucide-react'
import type { DateRange } from 'react-day-picker'
import { enUS, vi } from 'date-fns/locale'

import { Button, Calendar, Popover, PopoverContent, PopoverTrigger } from '@/components/ui'
import { DESKTOP_ACCOUNT_QUERY, useMediaQuery } from '@/hooks'
import { cn } from '@/lib/utils'
import { getPeriodRange, type AccountPeriod, type PeriodRange } from '@/utils'

const DAY = 'YYYY-MM-DD'
const toDate = (s?: string) => (s ? moment(s.slice(0, 10), DAY).toDate() : undefined)
const show = (d?: Date) => (d ? moment(d).format('DD/MM/YYYY') : '')
// nhãn gọn trên nút: bỏ năm nếu là năm nay
const short = (d?: Date) => (d ? moment(d).format(moment(d).isSame(moment(), 'year') ? 'DD/MM' : 'DD/MM/YY') : '')
const PRESETS = ['30d', '90d', 'year'] as const

/** Nút chọn thời gian (dạng ô chọn, khác hẳn chip lọc loại): menu 30 ngày · 3 tháng · Năm nay · Tuỳ chọn… → lịch chọn khoảng */
export function PeriodFilter({
  period,
  range,
  onChange,
}: {
  period: AccountPeriod
  range: PeriodRange
  onChange: (period: AccountPeriod, range: PeriodRange) => void
}) {
  const { t, i18n } = useTranslation(['profile'])
  const isDesktop = useMediaQuery(DESKTOP_ACCOUNT_QUERY)
  const [open, setOpen] = useState(false)
  const [view, setView] = useState<'menu' | 'range'>('menu')
  const [draft, setDraft] = useState<DateRange | undefined>()
  const today = moment().endOf('day').toDate()

  const isCustom = period === 'custom'
  const label = (p: AccountPeriod) => t(`profile.account.period.${p}`)
  const current = isCustom ? `${short(toDate(range.fromDate))} – ${short(toDate(range.toDate))}` : label(period)

  const handleOpenChange = (next: boolean) => {
    setOpen(next)
    if (next) setView('menu')
  }

  const pickPreset = (p: (typeof PRESETS)[number]) => {
    onChange(p, getPeriodRange(p))
    setOpen(false)
  }

  const openRange = () => {
    // khoảng tự chọn trước đó thì hiện lại; còn lại bắt đầu trống để chọn mới
    setDraft(isCustom ? { from: toDate(range.fromDate), to: toDate(range.toDate) } : undefined)
    setView('range')
  }

  const days = draft?.from && draft?.to ? moment(draft.to).diff(moment(draft.from), 'days') + 1 : 0
  const pickingEnd = !!draft?.from && !draft?.to

  const apply = () => {
    if (!draft?.from || !draft?.to) return
    onChange('custom', { fromDate: moment(draft.from).format(DAY), toDate: moment(draft.to).format(DAY) })
    setOpen(false)
  }

  const endpoint = (title: string, value: Date | undefined, active: boolean, placeholder: string) => (
    <div
      className={cn(
        'flex min-w-0 flex-1 flex-col rounded-lg border px-3 py-1.5 transition-colors',
        active ? 'border-primary bg-primary/5' : 'bg-muted/40',
      )}
    >
      <span className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{title}</span>
      <span className={cn('truncate whitespace-nowrap text-sm tabular-nums', value ? 'font-semibold' : 'text-muted-foreground')}>
        {value ? show(value) : placeholder}
      </span>
    </div>
  )

  const menuRow = 'flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary'

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={`${t('profile.account.period.label')}: ${current}`}
          className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border bg-card pl-2.5 pr-2 text-sm font-medium shadow-sm transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary data-[state=open]:bg-muted"
        >
          <CalendarDays className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
          <span className="tabular-nums">{current}</span>
          <ChevronDown className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
        </button>
      </PopoverTrigger>
      {view === 'menu' ? (
        <PopoverContent align="start" className="w-56 rounded-xl p-1.5 shadow-lg">
          <div role="group" aria-label={t('profile.account.period.label')} className="flex flex-col">
            {PRESETS.map((p) => (
              <button key={p} type="button" aria-pressed={period === p} className={menuRow} onClick={() => pickPreset(p)}>
                <span className={cn('flex-1', period === p && 'font-semibold')}>{label(p)}</span>
                {period === p && <Check className="h-4 w-4 text-primary" aria-hidden="true" />}
              </button>
            ))}
            <div className="mx-3 my-1 h-px bg-border" aria-hidden="true" />
            <button type="button" aria-pressed={isCustom} className={menuRow} onClick={openRange}>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className={cn(isCustom && 'font-semibold')}>{label('custom')}</span>
                {isCustom && <span className="text-xs tabular-nums text-muted-foreground">{`${show(toDate(range.fromDate))} – ${show(toDate(range.toDate))}`}</span>}
              </span>
              <ChevronRight className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            </button>
          </div>
        </PopoverContent>
      ) : (
        <PopoverContent align="start" className="w-auto max-w-[calc(100vw-2rem)] rounded-xl p-0 shadow-lg">
          <div className="flex items-center gap-2 border-b p-3">
            {endpoint(t('profile.account.period.from'), draft?.from, !draft?.from, t('profile.account.period.pickShort'))}
            <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            {endpoint(t('profile.account.period.to'), draft?.to, pickingEnd, t('profile.account.period.pickShort'))}
          </div>
          <Calendar
            mode="range"
            selected={draft}
            onSelect={setDraft}
            numberOfMonths={isDesktop ? 2 : 1}
            defaultMonth={moment(draft?.to ?? draft?.from ?? today).subtract(isDesktop ? 1 : 0, 'month').toDate()}
            disabled={{ after: today }}
            weekStartsOn={1}
            showOutsideDays={false}
            locale={i18n.language === 'en' ? enUS : vi}
            // "Tháng 11/2026" (gọn hơn "Tháng Mười Một 2026"), cùng kiểu nhãn nhóm tháng trong danh sách
            formatters={{
              formatCaption: (month) =>
                i18n.language === 'en'
                  ? moment(month).locale('en').format('MMMM YYYY')
                  : t('profile.account.month', { month: moment(month).format('MM/YYYY') }),
            }}
            className="p-3"
            classNames={{
              head_cell: 'w-9 text-[0.75rem] font-normal text-muted-foreground',
              cell: cn(
                'relative h-9 w-9 p-0 text-center text-sm',
                '[&:has([aria-selected])]:bg-primary/10',
                '[&:has(>.day-range-start)]:rounded-l-full [&:has(>.day-range-end)]:rounded-r-full',
                'first:[&:has([aria-selected])]:rounded-l-full last:[&:has([aria-selected])]:rounded-r-full',
              ),
              day: 'h-9 w-9 rounded-full p-0 text-sm font-normal transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary aria-selected:opacity-100',
              day_selected: 'bg-primary text-primary-foreground hover:bg-primary focus:bg-primary',
              day_range_middle: 'aria-selected:bg-transparent aria-selected:text-foreground hover:aria-selected:bg-primary/15',
              day_today: 'font-bold text-primary',
              day_outside: 'text-muted-foreground opacity-40',
              day_disabled: 'text-muted-foreground opacity-30 hover:bg-transparent',
            }}
          />
          <div className="flex items-center gap-2 border-t p-3">
            <span className="flex-1 text-sm text-muted-foreground">
              {/* hướng dẫn đầy đủ ở chân khung (ô Từ / Đến hẹp trên điện thoại) */}
              {days > 0
                ? t('profile.account.period.dayCount', { count: days })
                : pickingEnd
                  ? t('profile.account.period.pickEnd')
                  : t('profile.account.period.pickStart')}
            </span>
            <Button type="button" variant="ghost" size="sm" onClick={() => setOpen(false)}>
              {t('profile.account.period.cancel')}
            </Button>
            <Button type="button" size="sm" disabled={days === 0} onClick={apply}>
              {t('profile.account.period.apply')}
            </Button>
          </div>
        </PopoverContent>
      )}
    </Popover>
  )
}
