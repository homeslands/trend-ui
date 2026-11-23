import moment from 'moment'
import { isAxiosError } from 'axios'
import { TFunction } from 'i18next'

import { Role } from '@/constants'
import { IApiErrorResponse, IMenu, IMenuItem } from '@/types'

const DATE_FORMAT = 'YYYY-MM-DD'

export const toDateKey = (date: string | Date): string =>
  moment(date).format(DATE_FORMAT)

const isoDayIndex = (date: string | Date): number =>
  moment(date).isoWeekday() - 1

export const getMenuDayIndex = (
  menu: Pick<IMenu, 'date' | 'dayIndex'>,
): number => menu.dayIndex ?? isoDayIndex(menu.date)

export type MenuItemsDiff = {
  added: number
  removed: number
  stockReset: number
  isSame: boolean
}

// product có thể null ở runtime (sản phẩm đã xoá)
const buildProductMap = (items: IMenuItem[]) => {
  const map = new Map<string, IMenuItem>()
  for (const it of items) {
    const slug = it.product?.slug
    if (slug) map.set(slug, it)
  }
  return map
}

export const diffMenuItems = (
  source: IMenuItem[],
  target: IMenuItem[],
): MenuItemsDiff => {
  const sourceMap = buildProductMap(source)
  const targetMap = buildProductMap(target)

  let added = 0
  let stockReset = 0
  let stockChanged = false
  for (const [slug, src] of sourceMap) {
    const tgt = targetMap.get(slug)
    if (!tgt) {
      added++
      continue
    }
    if (src.product?.isLimit && tgt.product?.isLimit) {
      stockReset++
      if (src.defaultStock !== tgt.defaultStock) stockChanged = true
    }
  }

  let removed = 0
  for (const it of target) {
    const slug = it.product?.slug
    if (!slug || !sourceMap.has(slug)) removed++
  }

  return {
    added,
    removed,
    stockReset,
    isSame: added === 0 && removed === 0 && !stockChanged,
  }
}

export const getNextFreeDateForWeekday = (
  dayIndex: number,
  menus: IMenu[],
  today: string,
): string => {
  const used = new Set(menus.map((m) => toDateKey(m.date)))
  const cursor = moment(today, DATE_FORMAT)
  // tối đa ~1 năm để tránh vòng lặp vô hạn
  for (let i = 0; i < 400; i++) {
    const key = cursor.format(DATE_FORMAT)
    if (cursor.isoWeekday() - 1 === dayIndex && !used.has(key)) return key
    cursor.add(1, 'day')
  }
  return cursor.format(DATE_FORMAT)
}

export type CloneDateStatus = 'create' | 'overwrite' | 'blocked'

export const getCloneDateStatus = (
  date: string,
  menus: IMenu[],
  isTemplate: boolean,
  source: IMenu,
  today: string,
): CloneDateStatus => {
  if (date < today) return 'blocked'

  const sameDay = menus.filter((m) => toDateKey(m.date) === date)
  let sameSlot: IMenu | undefined

  if (!isTemplate) {
    sameSlot = sameDay.find((m) => !m.isTemplate)
    if (sameDay.some((m) => m.isTemplate)) return 'blocked'
  } else {
    const dayIndex = isoDayIndex(date)
    sameSlot = menus.find(
      (m) => m.isTemplate && getMenuDayIndex(m) === dayIndex,
    )
    if (sameDay.some((m) => m !== sameSlot && m.slug !== sameSlot?.slug))
      return 'blocked'
  }

  if (sameSlot && sameSlot.slug === source.slug) return 'blocked'
  return sameSlot ? 'overwrite' : 'create'
}

export const getBlankDateStatus = (
  date: string,
  menus: IMenu[],
  today: string,
): CloneDateStatus => {
  if (date < today) return 'blocked'
  const sameDay = menus.some((m) => toDateKey(m.date) === date)
  return sameDay ? 'blocked' : 'create'
}

export const getTemplateWeekdayState = (
  dayIndex: number,
  templates: IMenu[],
): { state: 'create' } | { state: 'locked'; template: IMenu } => {
  const template = templates.find(
    (m) => m.isTemplate && getMenuDayIndex(m) === dayIndex,
  )
  return template ? { state: 'locked', template } : { state: 'create' }
}

export const summarizeCloneDates = (
  dates: string[],
  menus: IMenu[],
  isTemplate: boolean,
  source: IMenu,
  today: string,
): { create: string[]; overwrite: string[]; blocked: string[] } => {
  const result = {
    create: [] as string[],
    overwrite: [] as string[],
    blocked: [] as string[],
  }
  for (const d of dates) {
    result[getCloneDateStatus(d, menus, isTemplate, source, today)].push(d)
  }
  return result
}

/** Số món còn sản phẩm (món của sản phẩm đã xoá có `product` null) */
export const countMenuProducts = (menu: Pick<IMenu, 'menuItems'>): number =>
  (menu.menuItems ?? []).filter((item) => !!item?.product).length

/**
 * Tên thực đơn khi chọn nguồn để chép: "Thực đơn mẫu Thứ hai",
 * "Thứ sáu 20/11/2026 (hôm nay)". `t` cần namespace `menu` + `common`.
 */
export const getCloneMenuLabel = (
  menu: IMenu,
  t: TFunction,
  today: string,
): string => {
  if (menu.date === undefined && menu.dayIndex === undefined) return menu.slug
  const day = t(`dayOfWeek.${getMenuDayIndex(menu)}`, { ns: 'common' })
  if (menu.isTemplate) return t('menu.cloneSourceTemplate', { day })
  const label = t('menu.cloneSourceDated', {
    day,
    date: moment(menu.date).format('DD/MM/YYYY'),
  })
  return toDateKey(menu.date) === today
    ? `${label} (${t('menu.today')})`
    : label
}

export const getDefaultSourceMenu = (
  menus: IMenu[],
  today: string,
): IMenu | undefined => {
  const todayMenu = menus.find(
    (m) => !m.isTemplate && toDateKey(m.date) === today,
  )
  if (todayMenu) return todayMenu

  const templates = menus.filter((m) => m.isTemplate)
  const dayIndex = isoDayIndex(today)
  const sameWeekday = templates.find((m) => getMenuDayIndex(m) === dayIndex)
  if (sameWeekday) return sameWeekday

  return [...templates].sort(
    (a, b) => moment(b.createdAt).valueOf() - moment(a.createdAt).valueOf(),
  )[0]
}

/**
 * Ngày đã bị chiếm khi tạo / sửa menu bằng form một ngày: đã có menu bất kỳ;
 * với menu mẫu thì thêm mọi ngày rơi vào thứ đã có mẫu.
 * Khi sửa, truyền `menus` đã bỏ chính menu đang sửa.
 */
export const isMenuDateTaken = (
  date: string,
  menus: IMenu[],
  isTemplate: boolean,
): boolean => {
  if (menus.some((m) => toDateKey(m.date) === date)) return true
  if (!isTemplate) return false
  const dayIndex = isoDayIndex(date)
  return menus.some((m) => m.isTemplate && getMenuDayIndex(m) === dayIndex)
}

export const extractMenuDates = (message?: string): string[] =>
  message?.match(/\d{4}-\d{2}-\d{2}/g) ?? []

export const canUseMenuSync = (roleName?: string): boolean =>
  roleName === Role.MANAGER ||
  roleName === Role.ADMIN ||
  roleName === Role.SUPER_ADMIN

export const applyCopyItemsSequentially = async (
  targetSlugs: string[],
  copy: (slug: string) => Promise<unknown>,
  onProgress?: (done: number) => void,
): Promise<{
  succeeded: string[]
  failed: { slug: string; code?: number; message?: string }[]
}> => {
  const succeeded: string[] = []
  const failed: { slug: string; code?: number; message?: string }[] = []
  let done = 0
  for (const slug of targetSlugs) {
    try {
      await copy(slug)
      succeeded.push(slug)
    } catch (error) {
      if (isAxiosError<IApiErrorResponse>(error)) {
        failed.push({
          slug,
          code: error.response?.data?.statusCode,
          message: error.response?.data?.message,
        })
      } else {
        failed.push({
          slug,
          message: error instanceof Error ? error.message : undefined,
        })
      }
    }
    done++
    onProgress?.(done)
  }
  return { succeeded, failed }
}

export const NON_RETRYABLE_CREATE_MENU_CODES = [117007, 117003] as const

export type CreateMenuFailure = {
  date: string
  code?: number
  message?: string
  retryable: boolean
}

export const createMenusSequentially = async (
  dates: string[],
  create: (date: string) => Promise<unknown>,
  onStatus?: (date: string, status: 'running' | 'done' | 'failed') => void,
): Promise<{ succeeded: string[]; failed: CreateMenuFailure[] }> => {
  const succeeded: string[] = []
  const failed: CreateMenuFailure[] = []
  for (const date of dates) {
    onStatus?.(date, 'running')
    try {
      await create(date)
      succeeded.push(date)
      onStatus?.(date, 'done')
    } catch (error) {
      let code: number | undefined
      let message: string | undefined
      if (isAxiosError<IApiErrorResponse>(error)) {
        code = error.response?.data?.statusCode
        message = error.response?.data?.message
      } else if (error instanceof Error) {
        message = error.message
      }
      const retryable = !(
        NON_RETRYABLE_CREATE_MENU_CODES as readonly number[]
      ).includes(code as number)
      failed.push({ date, code, message, retryable })
      onStatus?.(date, 'failed')
    }
  }
  return { succeeded, failed }
}

export const MENU_NOT_FOUND_CODE = 117002

export const isMenuNotFoundError = (error: unknown): boolean =>
  isAxiosError<IApiErrorResponse>(error) &&
  error.response?.data?.statusCode === MENU_NOT_FOUND_CODE

/** Món không còn trong thực đơn — khi xoá thì coi như đã xoá */
export const MENU_ITEM_NOT_FOUND_CODE = 113000

/** Món chưa được gắn khu bếp của chi nhánh (thêm món vào thực đơn) */
export const PRODUCT_NOT_IN_CHEF_AREA_CODE = 113006

/** Có slug không thuộc thực đơn (khoá / xoá nhiều món) — BE từ chối cả request */
export const MENU_ITEMS_NOT_IN_MENU_CODE = 113010

/** Số món tối đa của một request khoá / xoá nhiều món (BE) */
export const MAX_BULK_MENU_ITEMS = 200

export type BulkMenuItemsChunkResult = {
  /** slug đã xử lý xong (các lô thành công) */
  done: string[]
  /** slug chưa xử lý: lô lỗi + các lô sau */
  remaining: string[]
  error?: unknown
}

/**
 * Gửi khoá / xoá nhiều món theo lô ≤ 200 slug (mỗi lô một transaction ở BE, lỗi thì cả lô
 * không đổi); dừng ở lô lỗi đầu tiên. Thường chỉ một lô.
 */
export const runBulkMenuItemsInChunks = async (
  slugs: string[],
  request: (chunk: string[]) => Promise<unknown>,
): Promise<BulkMenuItemsChunkResult> => {
  const unique = [...new Set(slugs)]
  const done: string[] = []
  for (let i = 0; i < unique.length; i += MAX_BULK_MENU_ITEMS) {
    const chunk = unique.slice(i, i + MAX_BULK_MENU_ITEMS)
    try {
      await request(chunk)
    } catch (error) {
      return { done, remaining: unique.slice(i), error }
    }
    done.push(...chunk)
  }
  return { done, remaining: [] }
}

export type DeleteMenuItemFailure = {
  slug: string
  code?: number
  message?: string
}

/** Xoá lần lượt từng món (mỗi món ở một thực đơn khác nhau); 113000 tính là đã xoá */
export const deleteMenuItemsSequentially = async (
  slugs: string[],
  remove: (slug: string) => Promise<unknown>,
  onStatus?: (slug: string, status: 'running' | 'done' | 'failed') => void,
): Promise<{ succeeded: string[]; failed: DeleteMenuItemFailure[] }> => {
  const succeeded: string[] = []
  const failed: DeleteMenuItemFailure[] = []
  for (const slug of slugs) {
    onStatus?.(slug, 'running')
    try {
      await remove(slug)
      succeeded.push(slug)
      onStatus?.(slug, 'done')
    } catch (error) {
      // Chỉ lấy câu của BE (response.data.message); error.message của JS
      // (vd "Request failed with status code 500") không hiện cho người dùng
      let code: number | undefined
      let message: string | undefined
      if (isAxiosError<IApiErrorResponse>(error)) {
        const data = error.response?.data
        code = typeof data?.statusCode === 'number' ? data.statusCode : undefined
        message = typeof data?.message === 'string' ? data.message : undefined
      }
      if (code === MENU_ITEM_NOT_FOUND_CODE) {
        succeeded.push(slug)
        onStatus?.(slug, 'done')
        continue
      }
      failed.push({ slug, code, message })
      onStatus?.(slug, 'failed')
    }
  }
  return { succeeded, failed }
}
