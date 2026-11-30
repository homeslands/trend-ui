import { useMemo, useState } from 'react'
import moment from 'moment'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'

import { Button, Skeleton } from '@/components/ui'
import { CreateMenuDialog } from '@/components/app/dialog'
import type { CloneMenuInitialSelection } from '@/components/app/form'
import { useBranchMenus, useMenuClock, useUpcomingBranchMenus } from '@/hooks'
import { ROUTE } from '@/constants'
import { cn } from '@/lib/utils'
import type { IMenu } from '@/types'
import {
  buildUpcomingDays,
  buildWeekTemplates,
  UpcomingDay,
  UpcomingDayState,
  WeekTemplateSlot,
} from '@/utils'

const UPCOMING_DAYS = 14
const EMPTY_MENUS: IMenu[] = []

interface MenuWeekViewProps {
  branchSlug?: string
}

// lưới 7 cột từ 760px, 2 cột ở màn hẹp
const GRID = 'grid grid-cols-2 gap-2 min-[760px]:grid-cols-7'

const DOT: Record<UpcomingDayState, string> = {
  same: 'bg-green-600',
  diff: 'bg-amber-500',
  noTemplate: 'bg-border',
  pending: 'bg-border',
  missing: '',
  // vòng rỗng: primary cũng là cam → chấm đặc sẽ trông như "khác mẫu"
  template: 'border-2 border-primary bg-transparent',
}

function Dot({ state }: { state: UpcomingDayState }) {
  return (
    <i
      aria-hidden
      data-dot={state}
      className={cn('inline-block w-[7px] h-[7px] rounded-full shrink-0', DOT[state])}
    />
  )
}

export function MenuWeekView({ branchSlug }: MenuWeekViewProps) {
  const { t } = useTranslation(['menu', 'common'])
  const navigate = useNavigate()
  // giờ server theo múi giờ VN, tự cập nhật khi trang để mở qua nửa đêm / qua 1:00.
  // BE tự tạo lúc 1:00 sáng cho chính ngày đó; qua giờ đó hôm nay chưa có → sẽ không tự tạo nữa
  const { today, autoCreatePassed } = useMenuClock()
  // Mẫu: request nhỏ (7) → hiện trước. Ngày: chỉ tải từ hôm nay trở đi (không tải 100 thực đơn cũ)
  const {
    templates,
    isTemplatesLoading,
    isTemplatesError,
    refetch: refetchTemplates,
  } = useBranchMenus(branchSlug, { includeDated: false })
  const upcoming = useUpcomingBranchMenus(branchSlug, today)
  const datedMenus = upcoming.data ?? EMPTY_MENUS
  const isDatedLoading = upcoming.isLoading
  const isDatedError = upcoming.isError
  const slots = useMemo(() => buildWeekTemplates(templates), [templates])
  // useBranchMenus đã tách riêng thực đơn theo ngày (không lẫn mẫu)
  const days = useMemo(
    () => buildUpcomingDays(today, UPCOMING_DAYS, templates, datedMenus),
    [today, templates, datedMenus],
  )

  // Một wizard dùng chung cho mọi ô trống / "＋ Tạo mẫu";
  // `key` đổi mỗi lần mở → form dựng lại với lựa chọn sẵn mới
  const [wizard, setWizard] = useState<{
    open: boolean
    key: number
    selection?: CloneMenuInitialSelection
  }>({ open: false, key: 0 })

  const openWizard = (selection: CloneMenuInitialSelection) =>
    setWizard((prev) => ({ open: true, key: prev.key + 1, selection }))

  const openMenu = (slug: string) =>
    navigate(`${ROUTE.STAFF_MENU_AND_PRODUCT_MANAGEMENT}/${slug}`)

  const dayName = (dayIndex: number) =>
    t(`dayOfWeek.${dayIndex}`, { ns: 'common' })
  const dayShort = (dayIndex: number) => t(`menu.weekDayShort.${dayIndex}`)

  // Mẫu (7 thực đơn) về trước → hiện ngay; phần 14 ngày tới chờ thực đơn theo ngày (nặng hơn nhiều)
  if (!branchSlug || isTemplatesLoading) return <MenuWeekSkeleton />

  const loadError = (
    <div
      role="alert"
      className="flex flex-wrap gap-3 items-center p-4 text-sm rounded-md border border-destructive/40 bg-destructive/10 text-destructive"
    >
      <span>{t('menu.weekLoadError')}</span>
      <Button
        size="sm"
        variant="outline"
        onClick={() => (isTemplatesError ? refetchTemplates() : upcoming.refetch())}
      >
        {t('menu.weekRetry')}
      </Button>
    </div>
  )

  // Không có mẫu thì không tính được trạng thái ngày → báo lỗi cả khối
  if (isTemplatesError) return loadError

  const templateCard = (slot: WeekTemplateSlot) => {
    const name = dayName(slot.dayIndex)
    if (slot.template) {
      const template = slot.template
      const count = t('menu.weekItemCount', { count: slot.itemCount })
      return (
        <button
          key={slot.dayIndex}
          type="button"
          aria-label={`${name}, ${count}`}
          onClick={() => openMenu(template.slug)}
          className="flex flex-col gap-0.5 p-3 text-left rounded-lg border min-h-[78px] bg-background hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <b className="font-semibold">{name}</b>
          <span className="text-xs text-muted-foreground">{count}</span>
        </button>
      )
    }
    const empty = t('menu.weekNoTemplate')
    const action = t('menu.weekCreateTemplate')
    return (
      <button
        key={slot.dayIndex}
        type="button"
        aria-label={`${name}, ${empty}, ${action}`}
        onClick={() => openWizard({ type: 'template', dayIndex: slot.dayIndex })}
        className="flex flex-col gap-0.5 p-3 text-left bg-transparent rounded-lg border border-dashed min-h-[78px] hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
        <b className="font-semibold text-muted-foreground">{name}</b>
        <span className="text-xs text-muted-foreground">{empty}</span>
        <span className="mt-auto text-xs font-semibold text-primary">
          <span aria-hidden>＋ </span>
          {action}
        </span>
      </button>
    )
  }

  const dayStatus = (
    day: UpcomingDay,
  ): { status: string; hint?: string; warning?: boolean } => {
    const count = day.itemCount
    switch (day.state) {
      case 'same':
        return { status: t('menu.weekStateSame', { count }) }
      case 'diff':
        return {
          status: t('menu.weekStateDiff', { count, diff: day.diffCount }),
        }
      case 'noTemplate':
        return { status: t('menu.weekStateNoTemplate', { count }) }
      case 'template':
        return {
          status: t('menu.weekStateTemplate', { count }),
          hint: t('menu.weekStateTemplateHint', { day: dayShort(day.dayIndex) }),
        }
      case 'pending':
        if (day.isToday && autoCreatePassed) {
          return {
            status: t('menu.weekStatePending'),
            hint: t('menu.weekStatePendingTodayHint'),
            warning: true,
          }
        }
        return {
          status: t('menu.weekStatePending'),
          hint: t('menu.weekStatePendingHint', { day: dayShort(day.dayIndex) }),
        }
      case 'missing':
        return {
          status: t('menu.weekStateMissing'),
          hint: t('menu.weekStateMissingHint', { day: dayShort(day.dayIndex) }),
        }
    }
  }

  const dayCard = (day: UpcomingDay) => {
    const ddmm = moment(day.date, 'YYYY-MM-DD').format('DD/MM')
    const { status, hint, warning } = dayStatus(day)
    const todayLabel = t('menu.weekToday')
    const label = [
      `${dayName(day.dayIndex)} ${ddmm}`,
      day.isToday ? todayLabel : undefined,
      status,
      hint,
    ]
      .filter(Boolean)
      .join(', ')
    const menu = day.menu
    return (
      <button
        key={day.date}
        type="button"
        aria-label={label}
        aria-current={day.isToday ? 'date' : undefined}
        data-state={day.state}
        data-warning={warning ? 'true' : undefined}
        onClick={() => {
          if (menu) return openMenu(menu.slug)
          // "Chưa tạo" có mẫu → chép sẵn từ mẫu của thứ đó; không có mẫu → nguồn mặc định
          const template = day.state === 'pending' ? day.template : undefined
          openWizard(
            template
              ? { type: 'dated', date: day.date, sourceSlug: template.slug }
              : { type: 'dated', date: day.date },
          )
        }}
        className={cn(
          'flex flex-col gap-1 px-2.5 py-2 text-left rounded-lg border min-h-[92px] bg-background hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
          day.state === 'pending' && 'border-dashed bg-transparent',
          // ngày của chính mẫu: BE dùng chính mẫu → ô liền, tông primary trung tính
          day.state === 'template' && 'border-primary/30 bg-primary/5',
          warning && 'border-amber-500/60 bg-amber-500/10',
          day.state === 'missing' &&
            'border-dashed border-destructive/40 bg-destructive/10',
          day.isToday && 'border-primary ring-1 ring-inset ring-primary',
        )}
      >
        <span className="flex gap-1.5 justify-between items-baseline">
          <b className="text-[15px] tabular-nums">{ddmm}</b>
          <span className="text-xs text-muted-foreground">
            {dayShort(day.dayIndex)}
          </span>
        </span>
        {day.isToday && (
          <span className="text-[10px] font-bold tracking-wide uppercase text-primary">
            {todayLabel}
          </span>
        )}
        <span
          className={cn(
            'flex gap-1.5 items-center text-xs',
            day.state === 'pending' && 'text-muted-foreground',
            warning && 'text-amber-700 dark:text-amber-400',
            day.state === 'missing' && 'text-destructive',
          )}
        >
          {day.state === 'missing' || warning ? (
            <span aria-hidden>⚠</span>
          ) : (
            <Dot state={day.state} />
          )}
          {status}
        </span>
        {hint && (
          <span
            className={cn(
              'text-[11px]',
              (day.state === 'pending' || day.state === 'template') &&
                'text-muted-foreground',
              warning && 'text-amber-700 dark:text-amber-400',
            )}
          >
            {hint}
          </span>
        )}
      </button>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <section
        aria-labelledby="menu-week-templates"
        className="flex flex-col gap-3 p-4 rounded-xl border bg-background"
      >
        <div className="flex flex-wrap gap-x-3 gap-y-1 items-baseline">
          <h2 id="menu-week-templates" className="text-base font-semibold">
            {t('menu.weekTemplatesTitle')}
          </h2>
          <span className="text-sm text-muted-foreground">
            {t('menu.weekTemplatesHint')}
          </span>
        </div>
        <div className={GRID}>{slots.map(templateCard)}</div>
      </section>

      <section
        aria-labelledby="menu-week-days"
        className="flex flex-col gap-3 p-4 rounded-xl border bg-background"
      >
        <div className="flex flex-wrap gap-x-4 gap-y-1 justify-between items-baseline">
          <h2 id="menu-week-days" className="text-base font-semibold">
            {t('menu.weekDaysTitle')}
          </h2>
          <div className="flex flex-wrap gap-x-3.5 gap-y-1.5 text-xs text-muted-foreground">
            <span className="inline-flex gap-1.5 items-center">
              <Dot state="same" />
              {t('menu.weekLegendSame')}
            </span>
            <span className="inline-flex gap-1.5 items-center">
              <Dot state="diff" />
              {t('menu.weekLegendDiff')}
            </span>
            <span className="inline-flex gap-1.5 items-center">
              <Dot state="template" />
              {t('menu.weekLegendTemplate')}
            </span>
            <span className="inline-flex gap-1.5 items-center">
              <Dot state="pending" />
              {t('menu.weekLegendPending')}
            </span>
            <span className="text-destructive">
              <span aria-hidden>⚠ </span>
              {t('menu.weekLegendMissing')}
            </span>
          </div>
        </div>
        {isDatedLoading ? (
          <DaysSkeletonGrid testId="menu-week-days-skeleton" />
        ) : isDatedError ? (
          loadError
        ) : (
          <div className={GRID}>{days.map(dayCard)}</div>
        )}
      </section>

      <CreateMenuDialog
        key={wizard.key}
        open={wizard.open}
        onOpenChange={(open) => setWizard((prev) => ({ ...prev, open }))}
        initialSelection={wizard.selection}
      />
    </div>
  )
}

// Lưới chờ của phần 14 ngày tới (dùng cả khi mẫu đã hiện mà thực đơn theo ngày chưa về)
function DaysSkeletonGrid({ testId }: { testId?: string }) {
  return (
    <div data-testid={testId} aria-busy={testId ? 'true' : undefined} className={GRID}>
      {Array.from({ length: UPCOMING_DAYS }, (_, i) => (
        <Skeleton key={i} className="h-[92px]" />
      ))}
    </div>
  )
}

function MenuWeekSkeleton() {
  return (
    <div
      data-testid="menu-week-skeleton"
      aria-busy="true"
      className="flex flex-col gap-4"
    >
      <div className="flex flex-col gap-3 p-4 rounded-xl border">
        <Skeleton className="w-48 h-5" />
        <div className={GRID}>
          {Array.from({ length: 7 }, (_, i) => (
            <Skeleton key={i} className="h-[78px]" />
          ))}
        </div>
      </div>
      <div className="flex flex-col gap-3 p-4 rounded-xl border">
        <Skeleton className="w-48 h-5" />
        <DaysSkeletonGrid />
      </div>
    </div>
  )
}
