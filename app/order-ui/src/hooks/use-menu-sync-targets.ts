import { useMemo } from 'react'
import moment from 'moment'

import { useBranchMenus, useSpecificMenu } from '@/hooks/use-menu'
import { IMenu, ISpecificMenu } from '@/types'
import {
  diffMenuItems,
  getMenuDayIndex,
  MenuItemsDiff,
  toDateKey,
} from '@/utils/menu-sync'

export type MenuSyncRow = { menu: IMenu; diff: MenuItemsDiff; isToday: boolean }

const EMPTY_ROWS: MenuSyncRow[] = []

export const useMenuSyncTargets = (
  sourceSlug: string | undefined,
): {
  source?: ISpecificMenu
  templateRows: MenuSyncRow[]
  datedRows: MenuSyncRow[]
  differentCount: number
  isLoading: boolean
} => {
  // BE mặc định hasPaging = true (10 món/trang) → tắt để lấy đủ món của nguồn
  const sourceQuery = useSpecificMenu(
    { slug: sourceSlug, hasPaging: false },
    !!sourceSlug,
  )
  const source = sourceQuery.data?.result.items?.[0]
  const { templates, datedMenus, isLoading: isMenusLoading } = useBranchMenus(
    source?.branch?.slug,
  )

  const { templateRows, datedRows } = useMemo(() => {
    if (!source) return { templateRows: EMPTY_ROWS, datedRows: EMPTY_ROWS }
    const today = moment().format('YYYY-MM-DD')
    const toRow = (menu: IMenu): MenuSyncRow => ({
      menu,
      diff: diffMenuItems(source.menuItems ?? [], menu.menuItems ?? []),
      // BE coi menu (kể cả mẫu) mang ngày hôm nay là menu hôm nay
      isToday: toDateKey(menu.date) === today,
    })

    const templateRows = templates
      .filter((m) => m.slug !== source.slug)
      .sort((a, b) => getMenuDayIndex(a) - getMenuDayIndex(b))
      .map(toRow)
    const datedRows = datedMenus
      .filter((m) => m.slug !== source.slug && toDateKey(m.date) >= today)
      .sort((a, b) => toDateKey(a.date).localeCompare(toDateKey(b.date)))
      .map(toRow)
    return { templateRows, datedRows }
  }, [source, templates, datedMenus])

  const differentCount = useMemo(
    () =>
      [...templateRows, ...datedRows].filter((r) => !r.diff.isSame).length,
    [templateRows, datedRows],
  )

  return {
    source,
    templateRows,
    datedRows,
    differentCount,
    isLoading: sourceQuery.isLoading || isMenusLoading,
  }
}
