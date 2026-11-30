import moment from 'moment'

import { IMenu, IMenuItem } from '@/types'
import { countMenuProducts, getMenuDayIndex, toDateKey } from './menu-sync'

const DATE_FORMAT = 'YYYY-MM-DD'

const dayIndexOf = (date: string): number =>
  moment(date, DATE_FORMAT).isoWeekday() - 1

const addDays = (date: string, days: number): string =>
  moment(date, DATE_FORMAT).add(days, 'day').format(DATE_FORMAT)

// product có thể null ở runtime (sản phẩm đã xoá)
const productNames = (items: IMenuItem[] | undefined) => {
  const map = new Map<string, string>()
  for (const it of items ?? []) {
    const slug = it?.product?.slug
    if (slug) map.set(slug, it.product.name ?? slug)
  }
  return map
}

export type MenuItemsDelta = {
  added: string[]
  removed: string[]
  /** Số món ở `other` có sản phẩm đã xoá (product null) */
  deletedCount: number
  count: number
}

/**
 * Món có ở `other` không có ở `base` (added) và ngược lại (removed), theo product.slug.
 * Giống `diffMenuItems`: món sản phẩm đã xoá ở `other` tính là khác, ở `base` thì bỏ qua.
 * Chênh tồn kho không tính (theo spec).
 */
export const getMenuItemsDelta = (
  base: IMenuItem[],
  other: IMenuItem[],
): MenuItemsDelta => {
  const baseMap = productNames(base)
  const otherMap = productNames(other)
  const sort = (names: string[]) =>
    names.sort((a, b) => a.localeCompare(b, 'vi'))
  const added = sort(
    [...otherMap].filter(([slug]) => !baseMap.has(slug)).map(([, n]) => n),
  )
  const removed = sort(
    [...baseMap].filter(([slug]) => !otherMap.has(slug)).map(([, n]) => n),
  )
  const deletedCount = (other ?? []).filter((it) => !it?.product?.slug).length
  return {
    added,
    removed,
    deletedCount,
    count: added.length + removed.length + deletedCount,
  }
}

export type WeekTemplateSlot = {
  dayIndex: number
  template?: IMenu
  itemCount: number
}

export const buildWeekTemplates = (templates: IMenu[]): WeekTemplateSlot[] =>
  Array.from({ length: 7 }, (_, dayIndex) => {
    const template = templates.find(
      (m) => m.isTemplate && getMenuDayIndex(m) === dayIndex,
    )
    return {
      dayIndex,
      template,
      itemCount: template ? countMenuProducts(template) : 0,
    }
  })

export const findTemplateForDate = (
  templates: IMenu[],
  date: string,
): IMenu | undefined => {
  const dayIndex = dayIndexOf(date)
  return templates.find((m) => m.isTemplate && getMenuDayIndex(m) === dayIndex)
}

const findDatedMenu = (datedMenus: IMenu[], date: string): IMenu | undefined =>
  datedMenus.find((m) => toDateKey(m.date) === date)

// Mẫu được lưu với ngày thật; vào ngày đó BE dùng chính mẫu làm thực đơn
// (scheduler 1:00 thấy đã có thực đơn nên không tạo bản theo ngày)
const isTemplateOwnDate = (template: IMenu | undefined, date: string) =>
  !!template && toDateKey(template.date) === date

export type UpcomingDayState =
  | 'same'
  | 'diff'
  | 'noTemplate'
  | 'pending'
  | 'missing'
  | 'template'

export type UpcomingDay = {
  date: string
  dayIndex: number
  isToday: boolean
  menu?: IMenu
  template?: IMenu
  state: UpcomingDayState
  itemCount: number
  diffCount: number
}

export const buildUpcomingDays = (
  today: string,
  count: number,
  templates: IMenu[],
  datedMenus: IMenu[],
): UpcomingDay[] =>
  Array.from({ length: count }, (_, i) => {
    const date = addDays(today, i)
    const datedMenu = findDatedMenu(datedMenus, date)
    const template = findTemplateForDate(templates, date)
    // thực đơn theo ngày (nếu có) vẫn thắng ngày của chính mẫu
    const isOwnDate = !datedMenu && isTemplateOwnDate(template, date)
    const menu = isOwnDate ? template : datedMenu
    // ngày của chính mẫu: so mẫu với chính nó → không có khác biệt
    const diffCount =
      menu && template && !isOwnDate
        ? getMenuItemsDelta(template.menuItems ?? [], menu.menuItems ?? [])
            .count
        : 0
    let state: UpcomingDayState
    if (isOwnDate) state = 'template'
    else if (menu && template) state = diffCount === 0 ? 'same' : 'diff'
    else if (menu) state = 'noTemplate'
    else if (template) state = 'pending'
    else state = 'missing'
    return {
      date,
      dayIndex: dayIndexOf(date),
      isToday: date === today,
      menu,
      template,
      state,
      itemCount: menu ? countMenuProducts(menu) : 0,
      diffCount,
    }
  })

export type TemplateUpcoming = {
  date: string
  menu?: IMenu
  state: 'same' | 'diff' | 'pending' | 'template'
  diffCount: number
}

/** `limit` ngày cùng thứ với mẫu, từ hôm nay (gồm hôm nay), kể cả ngày chưa có thực đơn */
export const getTemplateUpcoming = (
  template: IMenu,
  datedMenus: IMenu[],
  today: string,
  limit: number,
): TemplateUpcoming[] => {
  const target = getMenuDayIndex(template)
  const offset = (target - dayIndexOf(today) + 7) % 7
  return Array.from({ length: limit }, (_, k) => {
    const date = addDays(today, offset + k * 7)
    const menu = findDatedMenu(datedMenus, date)
    if (!menu && isTemplateOwnDate(template, date)) {
      return { date, menu: template, state: 'template', diffCount: 0 }
    }
    const diffCount = menu
      ? getMenuItemsDelta(template.menuItems ?? [], menu.menuItems ?? []).count
      : 0
    const state = !menu ? 'pending' : diffCount === 0 ? 'same' : 'diff'
    return { date, menu, state, diffCount }
  })
}
