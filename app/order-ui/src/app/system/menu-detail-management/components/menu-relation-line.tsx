import { ReactNode, useId, useMemo, useState } from 'react'
import moment from 'moment'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui'
import { ApplyMenuItemsDialog } from '@/components/app/dialog'
import { useBranchMenus, useMenuClock } from '@/hooks'
import { ROUTE } from '@/constants'
import { cn } from '@/lib/utils'
import {
  findTemplateForDate,
  getMenuDayIndex,
  getMenuItemsDelta,
  getTemplateUpcoming,
  toDateKey,
} from '@/utils'
import { IMenu } from '@/types'

const DATE_FORMAT = 'YYYY-MM-DD'
// số ngày sắp tới cùng thứ hiện ở dòng liên hệ của mẫu
const TEMPLATE_UPCOMING_LIMIT = 3
// số tên món tối đa mỗi loại (thêm / bỏ), còn lại gộp "+n"
const MAX_NAMES = 3

type ChipState = 'same' | 'diff' | 'pending' | 'template'

const CHIP =
  'inline-flex max-w-full items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-left text-xs tabular-nums [overflow-wrap:anywhere]'
const CHIP_STATE: Record<ChipState, string> = {
  same: 'border-green-600/30 bg-green-600/10 text-green-800 dark:text-green-300',
  diff: 'border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300',
  pending: 'border-dashed bg-transparent text-muted-foreground',
  template: 'border-primary/30 bg-primary/5',
}
const CHIP_WARNING =
  'border-amber-500/60 bg-amber-500/10 text-amber-700 dark:text-amber-400'
const CHIP_BUTTON =
  'hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary'
const DOT: Record<ChipState, string> = {
  same: 'bg-green-600',
  diff: 'bg-amber-500',
  pending: 'bg-border',
  // vòng rỗng: primary cũng là cam → chấm đặc sẽ trông như "khác mẫu"
  template: 'border-2 border-primary bg-transparent',
}

const formatNames = (names: string[]) => {
  const shown = names.slice(0, MAX_NAMES).join(', ')
  const rest = names.length - MAX_NAMES
  return rest > 0 ? `${shown} +${rest}` : shown
}

interface MenuRelationLineProps {
  /** Thực đơn đang xem (dữ liệu chi tiết — món mới nhất) */
  menu: IMenu
  /** Có quyền áp dụng sang thực đơn khác (`canUseMenuSync`) */
  canSync: boolean
}

/**
 * Dòng liên hệ mẫu ↔ thực đơn theo ngày ở phần đầu trang chi tiết.
 * Ẩn khi đang tải / lỗi danh sách thực đơn của chi nhánh (lỗi đã hiện ở chế độ "Theo tuần").
 */
export function MenuRelationLine({ menu, canSync }: MenuRelationLineProps) {
  const { t } = useTranslation(['menu', 'common'])
  const navigate = useNavigate()
  const labelId = useId()
  const branchSlug = menu.branch?.slug
  const { templates, datedMenus, isLoading, isError } =
    useBranchMenus(branchSlug)
  const [isReapplyOpen, setIsReapplyOpen] = useState(false)

  // giờ server theo múi giờ VN, tự cập nhật khi trang để mở qua nửa đêm / qua 1:00.
  // BE tự tạo lúc 1:00 sáng cho chính ngày đó; qua giờ đó hôm nay chưa có → sẽ không tự tạo nữa
  const { today, autoCreatePassed } = useMenuClock()

  const upcoming = useMemo(
    () =>
      menu.isTemplate
        ? getTemplateUpcoming(menu, datedMenus, today, TEMPLATE_UPCOMING_LIMIT)
        : [],
    [menu, datedMenus, today],
  )
  const dateKey = toDateKey(menu.date)
  const template = useMemo(
    () => (menu.isTemplate ? undefined : findTemplateForDate(templates, dateKey)),
    [menu.isTemplate, templates, dateKey],
  )
  const delta = useMemo(
    () =>
      template
        ? getMenuItemsDelta(template.menuItems ?? [], menu.menuItems ?? [])
        : undefined,
    [template, menu.menuItems],
  )

  if (!branchSlug || isLoading || isError) return null

  const weekday = (dayIndex: number) =>
    t(`dayOfWeek.${dayIndex}`, { ns: 'common' })
  const ddmm = (date: string) => moment(date, DATE_FORMAT).format('DD/MM')
  const openMenu = (slug: string) =>
    navigate(`${ROUTE.STAFF_MENU_AND_PRODUCT_MANAGEMENT}/${slug}`)

  const chip = ({
    key,
    state,
    text,
    warning,
    onClick,
  }: {
    key?: string
    state: ChipState
    text: string
    warning?: boolean
    onClick?: () => void
  }) => {
    const content: ReactNode = (
      <>
        {warning ? (
          <span aria-hidden>⚠</span>
        ) : (
          <i
            aria-hidden
            data-dot={state}
            className={cn('inline-block h-[7px] w-[7px] shrink-0 rounded-full', DOT[state])}
          />
        )}
        {text}
      </>
    )
    const className = cn(CHIP, CHIP_STATE[state], warning && CHIP_WARNING)
    return onClick ? (
      <button
        key={key}
        type="button"
        data-testid="relation-chip"
        data-state={state}
        aria-describedby={labelId}
        onClick={onClick}
        className={cn(className, CHIP_BUTTON)}
      >
        {content}
      </button>
    ) : (
      <span
        key={key}
        data-testid="relation-chip"
        data-state={state}
        data-warning={warning ? 'true' : undefined}
        className={className}
      >
        {content}
      </span>
    )
  }

  let body: ReactNode
  if (menu.isTemplate) {
    body = (
      <>
        <span id={labelId} className="text-muted-foreground">
          {t('menu.relationTemplateLabel')}
        </span>
        {upcoming.map((day) => {
          const date = ddmm(day.date)
          const dayMenu = day.menu
          // ngày của chính mẫu: chính trang này → không bấm
          if (day.state === 'template') {
            return chip({
              key: day.date,
              state: 'template',
              text: t('menu.relationTemplateSelf', { date }),
            })
          }
          if (day.state === 'pending' || !dayMenu) {
            const warning = day.date === today && autoCreatePassed
            return chip({
              key: day.date,
              state: 'pending',
              warning,
              text: warning
                ? t('menu.relationTemplatePendingToday', { date })
                : t('menu.relationTemplatePending', { date }),
            })
          }
          return chip({
            key: day.date,
            state: day.state,
            text:
              day.state === 'same'
                ? t('menu.relationTemplateSame', { date })
                : t('menu.relationTemplateDiff', {
                    date,
                    count: day.diffCount,
                  }),
            onClick: () => openMenu(dayMenu.slug),
          })
        })}
      </>
    )
  } else if (!template || !delta) {
    body = (
      <span className="text-muted-foreground">
        {t('menu.relationNoTemplate', {
          day: weekday(moment(dateKey, DATE_FORMAT).isoWeekday() - 1),
        })}
      </span>
    )
  } else {
    const templateLabel = weekday(getMenuDayIndex(template))
    const isDiff = delta.count > 0
    const details = [
      delta.added.length > 0 &&
        t('menu.relationAdded', { names: formatNames(delta.added) }),
      delta.removed.length > 0 &&
        t('menu.relationRemoved', { names: formatNames(delta.removed) }),
      delta.deletedCount > 0 &&
        t('menu.relationDeletedItems', { count: delta.deletedCount }),
    ]
      .filter(Boolean)
      .join(', ')
    // chỉ lấy lại cho thực đơn từ hôm nay trở đi (quá khứ không còn bán)
    const canReapply = canSync && dateKey >= today
    body = (
      <>
        <span id={labelId} className="text-muted-foreground">
          {t('menu.relationDatedLabel', { day: templateLabel })}
        </span>
        {chip({
          state: isDiff ? 'diff' : 'same',
          text: isDiff
            ? t('menu.relationDatedDiff', { count: delta.count, details })
            : t('menu.relationDatedSame'),
          onClick: () => openMenu(template.slug),
        })}
        {canReapply && isDiff && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => setIsReapplyOpen(true)}
          >
            {t('menu.relationReapply')}
          </Button>
        )}
        {/* giữ dialog khi đã lấy lại xong (hết khác → nút ẩn nhưng dialog còn hiện kết quả) */}
        {canReapply && (
          <ApplyMenuItemsDialog
            sourceSlug={template.slug}
            sourceLabel={templateLabel}
            open={isReapplyOpen}
            onOpenChange={setIsReapplyOpen}
            initialTargets={[menu.slug]}
          />
        )}
      </>
    )
  }

  return (
    <div
      data-testid="menu-relation-line"
      className="flex basis-full flex-wrap items-center gap-x-2 gap-y-1.5 border-t border-dashed pt-3 text-sm"
    >
      {body}
    </div>
  )
}
