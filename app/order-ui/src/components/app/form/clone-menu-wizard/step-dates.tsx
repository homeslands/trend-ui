import { useTranslation } from 'react-i18next'
import { Info, Loader2, X } from 'lucide-react'

import { Button } from '@/components/ui'
import { cn } from '@/lib/utils'
import { CloneDateStatus } from '@/utils'
import { IMenu } from '@/types'
import {
  CloneMenuCalendarLegend,
  CloneMenuDateCalendar,
} from '../clone-menu-date-calendar'
import { CloneMenuWeekdayPicker } from '../clone-menu-weekday-picker'
import {
  CloneMenuSelectionPanel,
  ICloneSelectionItem,
} from '../clone-menu-selection-panel'
import { CloneStepHeading } from './step-heading'

const NOTICE_ID = 'clone-menu-dates-notice'

export type CloneQuickPick = 'next7Days' | 'nextWeek'

interface ICloneMenuDatesStepProps {
  isTemplate: boolean
  isBlank: boolean
  /** Nhãn nguồn khi chép; không có khi tạo trống */
  sourceLabel?: string
  maxDates: number
  /** Thông báo bị bỏ ngày / đổi loại; null = không có */
  notice: string | null
  onDismissNotice: () => void
  /** Tháng lịch đang xem (giữ ở form cha qua các bước) */
  calendarMonth?: Date
  onCalendarMonthChange?: (month: Date) => void
  isLoading: boolean
  disabled?: boolean
  // theo ngày
  today: string
  selectedDates: string[]
  isAtMax: boolean
  getStatus: (date: string) => CloneDateStatus
  getBlockedReason: (date: string) => string
  onDatesChange: (dates: string[]) => void
  onQuickPick: (pick: CloneQuickPick) => void
  onClearDates: () => void
  // mẫu
  templates: IMenu[]
  selectedWeekdays: number[]
  getTargetDate: (dayIndex: number) => string
  onToggleWeekday: (dayIndex: number) => void
  onOpenTemplate: (template: IMenu) => void
  // cột "Đã chọn"
  createItems: ICloneSelectionItem[]
  overwriteItems: ICloneSelectionItem[]
}

/** Bước Ngày / Thứ: lịch (hoặc thẻ thứ) + cột "Đã chọn". */
export function CloneMenuDatesStep({
  isTemplate,
  isBlank,
  sourceLabel,
  maxDates,
  notice,
  onDismissNotice,
  calendarMonth,
  onCalendarMonthChange,
  isLoading,
  disabled = false,
  today,
  selectedDates,
  isAtMax,
  getStatus,
  getBlockedReason,
  onDatesChange,
  onQuickPick,
  onClearDates,
  templates,
  selectedWeekdays,
  getTargetDate,
  onToggleWeekday,
  onOpenTemplate,
  createItems,
  overwriteItems,
}: ICloneMenuDatesStepProps) {
  const { t } = useTranslation(['menu'])

  const what =
    isBlank || !sourceLabel
      ? t('menu.wizardDatesBlank')
      : t('menu.wizardDatesCopyFrom', { source: sourceLabel })
  const rule = isTemplate
    ? t('menu.wizardWeekdaysNote')
    : isBlank
      ? t('menu.wizardDatesBlankNote')
      : t('menu.wizardDatesOverwriteNote')

  const loader = (height: string) => (
    <div className={cn('flex items-center justify-center', height)}>
      <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
    </div>
  )

  return (
    <section
      aria-labelledby="clone-menu-step-dates"
      className="flex flex-col gap-4"
    >
      <CloneStepHeading
        id="clone-menu-step-dates"
        title={t(
          isTemplate ? 'menu.wizardWeekdaysTitle' : 'menu.wizardDatesTitle',
        )}
        aside={
          isTemplate
            ? t('menu.cloneStepWeekdaysHint')
            : t('menu.cloneStepDatesHint', { max: maxDates })
        }
        description={`${what} ${rule}`}
        describedBy={notice ? NOTICE_ID : undefined}
      />

      {notice && (
        <div
          id={NOTICE_ID}
          role="status"
          className="flex items-start gap-2.5 rounded-lg border border-primary/30 bg-primary/5 px-3 py-2.5 text-[13px]"
        >
          <Info
            aria-hidden="true"
            className="mt-0.5 h-4 w-4 shrink-0 text-primary"
          />
          <span className="min-w-0 flex-1">{notice}</span>
          <button
            type="button"
            aria-label={t('menu.wizardNoticeDismiss')}
            onClick={onDismissNotice}
            className="rounded-sm p-0.5 text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_15rem]">
        {isTemplate ? (
          isLoading ? (
            loader('h-40')
          ) : (
            <CloneMenuWeekdayPicker
              selected={selectedWeekdays}
              templates={templates}
              disabled={disabled}
              getTargetDate={getTargetDate}
              onToggle={onToggleWeekday}
              onOpenTemplate={onOpenTemplate}
            />
          )
        ) : (
          <div className="flex min-w-0 flex-col gap-3 rounded-lg border p-3">
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={isLoading || disabled}
                onClick={() => onQuickPick('next7Days')}
              >
                {t('menu.cloneNext7Days')}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={isLoading || disabled}
                onClick={() => onQuickPick('nextWeek')}
              >
                {t('menu.cloneNextWeek')}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                disabled={selectedDates.length === 0 || disabled}
                onClick={onClearDates}
              >
                {t('menu.cloneClearSelection')}
              </Button>
            </div>
            {isLoading ? (
              loader('h-72')
            ) : (
              <CloneMenuDateCalendar
                today={today}
                selectedDates={selectedDates}
                isAtMax={isAtMax}
                getStatus={getStatus}
                getBlockedReason={getBlockedReason}
                disabled={disabled}
                onChange={onDatesChange}
                month={calendarMonth}
                onMonthChange={onCalendarMonthChange}
              />
            )}
            <CloneMenuCalendarLegend showHasMenu={!isBlank} />
          </div>
        )}

        <CloneMenuSelectionPanel
          createItems={createItems}
          overwriteItems={overwriteItems}
          emptyText={t(
            isTemplate
              ? 'menu.cloneSelectedEmptyTemplate'
              : 'menu.cloneSelectedEmpty',
          )}
          disabled={disabled}
          maxNote={
            !isTemplate && isAtMax
              ? t('menu.cloneMaxDates', { max: maxDates })
              : undefined
          }
        />
      </div>
    </section>
  )
}
