import { isAxiosError } from 'axios'

import {
  IAddMenuItemRequest,
  IApiErrorResponse,
  IMenu,
  IMenuItem,
  IProduct,
  IUpdateMenuItemRequest,
} from '@/types'
import {
  getMenuDayIndex,
  runBulkMenuItemsInChunks,
  toDateKey,
} from './menu-sync'

export type MenuDeltaChange =
  | {
      id: string
      type: 'add'
      product: IProduct
      isLimit: boolean
      defaultStock: number | null
    }
  | { id: string; type: 'remove'; product: IProduct }
  | { id: string; type: 'stock'; product: IProduct; from: number; to: number }

export type MenuDeltaPlan = {
  add: IAddMenuItemRequest[]
  remove: { menuItemSlug: string; productName: string }[]
  stock: { menuItem: IMenuItem; to: number }[]
  skippedStock: { productName: string; current: number; to: number }[]
}

export type MenuDeltaApi = {
  addItems(items: IAddMenuItemRequest[]): Promise<unknown>
  /** Gỡ nhiều món của một thực đơn (DELETE /menu-item/bulk, ≤ 200 món mỗi request) */
  removeItems(menuSlug: string, slugs: string[]): Promise<unknown>
  updateItem(req: IUpdateMenuItemRequest): Promise<unknown>
}

export type MenuDeltaRunResult =
  | { ok: true }
  | { ok: false; code?: number; message?: string }

// product có thể null ở runtime (sản phẩm đã xoá)
const byProductSlug = (items: IMenuItem[]) => {
  const map = new Map<string, IMenuItem>()
  for (const it of items) {
    const slug = it?.product?.slug
    if (slug) map.set(slug, it)
  }
  return map
}

const byName = <T extends { product: IProduct }>(a: T, b: T) =>
  (a.product.name ?? '').localeCompare(b.product.name ?? '')

/** Thay đổi trong một lần sửa: thêm, bỏ, đổi số mỗi ngày (khoá bán không tính) */
export const getMenuSessionChanges = (
  snapshot: IMenuItem[],
  current: IMenuItem[],
): MenuDeltaChange[] => {
  const before = byProductSlug(snapshot)
  const after = byProductSlug(current)

  const adds: MenuDeltaChange[] = []
  const removes: MenuDeltaChange[] = []
  const stocks: MenuDeltaChange[] = []

  for (const [slug, cur] of after) {
    const old = before.get(slug)
    if (!old) {
      const isLimit = !!cur.product.isLimit
      adds.push({
        id: `add:${slug}`,
        type: 'add',
        product: cur.product,
        isLimit,
        defaultStock: isLimit ? (cur.defaultStock ?? null) : null,
      })
    } else if (
      cur.product.isLimit &&
      (old.defaultStock ?? 0) !== (cur.defaultStock ?? 0)
    ) {
      stocks.push({
        id: `stock:${slug}`,
        type: 'stock',
        product: cur.product,
        from: old.defaultStock ?? 0,
        to: cur.defaultStock ?? 0,
      })
    }
  }
  for (const [slug, old] of before) {
    if (!after.has(slug)) {
      removes.push({
        id: `remove:${slug}`,
        type: 'remove',
        product: old.product,
      })
    }
  }
  return [...adds.sort(byName), ...removes.sort(byName), ...stocks.sort(byName)]
}

export const planMenuDelta = (
  target: IMenu,
  changes: MenuDeltaChange[],
): MenuDeltaPlan => {
  const items = byProductSlug(target.menuItems ?? [])
  const plan: MenuDeltaPlan = {
    add: [],
    remove: [],
    stock: [],
    skippedStock: [],
  }

  for (const change of changes) {
    const existing = items.get(change.product.slug)
    if (change.type === 'add') {
      if (existing) continue
      plan.add.push({
        menuSlug: target.slug,
        productSlug: change.product.slug,
        productName: change.product.name,
        isLimit: change.isLimit,
        defaultStock: change.isLimit ? (change.defaultStock ?? 0) : 0,
      })
    } else if (change.type === 'remove') {
      if (!existing) continue
      plan.remove.push({
        menuItemSlug: existing.slug,
        productName: change.product.name,
      })
    } else {
      if (!existing || !existing.product.isLimit) continue
      if ((existing.defaultStock ?? 0) === change.to) continue
      const current = existing.currentStock ?? 0
      if (current > change.to) {
        plan.skippedStock.push({
          productName: change.product.name,
          current,
          to: change.to,
        })
      } else {
        plan.stock.push({ menuItem: existing, to: change.to })
      }
    }
  }
  return plan
}

/** Kế hoạch chỉ có `skippedStock` vẫn là rỗng (không có gì để gọi BE) */
export const isEmptyMenuDeltaPlan = (plan: MenuDeltaPlan): boolean =>
  plan.add.length === 0 && plan.remove.length === 0 && plan.stock.length === 0

/** Mã + câu lỗi của BE (axios); lỗi khác → rỗng */
export const getMenuDeltaApiError = (
  error: unknown,
): { code?: number; message?: string } => {
  // Chỉ lấy câu của BE; error.message của JS không hiện cho người dùng
  if (!isAxiosError<IApiErrorResponse>(error)) return {}
  const data = error.response?.data
  return {
    code: typeof data?.statusCode === 'number' ? data.statusCode : undefined,
    message: typeof data?.message === 'string' ? data.message : undefined,
  }
}

/** Thêm (một lần bulk) → gỡ (bulk, theo lô 200) → sửa số; dừng ở lỗi đầu tiên */
export const runMenuDeltaPlan = async (
  menuSlug: string,
  plan: MenuDeltaPlan,
  api: MenuDeltaApi,
): Promise<MenuDeltaRunResult> => {
  try {
    if (plan.add.length > 0) await api.addItems(plan.add)
  } catch (error) {
    return { ok: false, ...getMenuDeltaApiError(error) }
  }

  // kế hoạch lập từ thực đơn vừa đọc lại → slug còn đúng; lệch (113010) thì báo lỗi, thử lại sẽ đọc lại
  if (plan.remove.length > 0) {
    const { error } = await runBulkMenuItemsInChunks(
      plan.remove.map((r) => r.menuItemSlug),
      (chunk) => api.removeItems(menuSlug, chunk),
    )
    if (error) return { ok: false, ...getMenuDeltaApiError(error) }
  }

  for (const { menuItem, to } of plan.stock) {
    try {
      await api.updateItem({
        slug: menuItem.slug,
        menuSlug,
        productSlug: menuItem.product.slug,
        productName: menuItem.product.name,
        defaultStock: to,
        isLocked: menuItem.isLocked,
        isResetCurrentStock: false,
      })
    } catch (error) {
      return { ok: false, ...getMenuDeltaApiError(error) }
    }
  }
  return { ok: true }
}

export const getProductMenuTargets = (
  productSlug: string,
  menus: IMenu[],
  today: string,
): { menu: IMenu; menuItem?: IMenuItem; isToday: boolean }[] => {
  const templates = menus
    .filter((m) => m.isTemplate)
    .sort((a, b) => getMenuDayIndex(a) - getMenuDayIndex(b))
  const dated = menus
    .filter((m) => !m.isTemplate && toDateKey(m.date) >= today)
    .sort((a, b) => toDateKey(a.date).localeCompare(toDateKey(b.date)))

  return [...templates, ...dated].map((menu) => ({
    menu,
    menuItem: (menu.menuItems ?? []).find(
      (it) => it?.product?.slug === productSlug,
    ),
    isToday: !menu.isTemplate && toDateKey(menu.date) === today,
  }))
}
