import {
  IAddMenuItemRequest,
  IApiResponse,
  ICatalog,
  IMenuItem,
  IPaginationResponse,
  IProduct,
  ISpecificMenu,
  IUpdateMenuItemRequest,
} from '@/types'
import { formatCurrency } from './formatCurrency'

export type MenuStockState = 'unlimited' | 'ok' | 'low' | 'out'
export type MenuDetailFilter = 'all' | 'low' | 'limited' | 'locked'

const LOW_STOCK_RATIO = 0.25

/** Nhóm của các món có sản phẩm đã bị xoá (luôn đứng cuối) */
export const DELETED_PRODUCT_GROUP_KEY = '__deleted-product'

// Dữ liệu cũ: BE từng xoá mềm sản phẩm nên `product` có thể null ở runtime dù kiểu IMenuItem không ghi
export const hasProduct = (item: IMenuItem): boolean => !!item?.product

// product.isLimit là nguồn sự thật; currentStock/defaultStock có thể null khi không giới hạn
export const getMenuItemStockState = (item: IMenuItem): MenuStockState => {
  if (!item.product?.isLimit) return 'unlimited'
  const cur = item.currentStock
  const def = item.defaultStock
  if (cur == null) return 'ok'
  if (cur === 0) return 'out'
  if (def != null && def > 0 && cur / def <= LOW_STOCK_RATIO) return 'low'
  return 'ok'
}

export const normalizeSearch = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd')
    .toLowerCase()
    .trim()

// Món của sản phẩm đã xoá chỉ nằm trong "Tất cả"
const matchesFilter = (item: IMenuItem, filter: MenuDetailFilter): boolean => {
  if (filter !== 'all' && !hasProduct(item)) return false
  switch (filter) {
    case 'low': {
      const s = getMenuItemStockState(item)
      return s === 'low' || s === 'out'
    }
    case 'limited':
      return !!item.product?.isLimit
    case 'locked':
      return !!item.isLocked
    default:
      return true
  }
}

export const filterMenuItems = (
  items: IMenuItem[],
  filter: MenuDetailFilter,
  search: string,
): IMenuItem[] => {
  const q = normalizeSearch(search)
  return items.filter(
    (item) =>
      matchesFilter(item, filter) &&
      // món của sản phẩm đã xoá không khớp ô tìm nào
      (!q ||
        (hasProduct(item) &&
          normalizeSearch(item.product.name ?? '').includes(q))),
  )
}

export const countMenuItems = (
  items: IMenuItem[],
): Record<MenuDetailFilter, number> => ({
  all: items.length,
  low: filterMenuItems(items, 'low', '').length,
  limited: filterMenuItems(items, 'limited', '').length,
  locked: filterMenuItems(items, 'locked', '').length,
})

export const groupMenuItemsByCatalog = (
  items: IMenuItem[],
  catalogs: ICatalog[],
): { key: string; name: string | null; items: IMenuItem[] }[] => {
  const known = new Set(catalogs.map((c) => c.slug))
  const withProduct = items.filter(hasProduct)
  const groups = catalogs
    .map((c) => ({
      key: c.slug,
      name: c.name as string | null,
      items: withProduct.filter((i) => i.product.catalog?.slug === c.slug),
    }))
    .filter((g) => g.items.length > 0)
  const other = withProduct.filter((i) => {
    const slug = i.product.catalog?.slug
    return !slug || !known.has(slug)
  })
  if (other.length > 0) groups.push({ key: 'other', name: null, items: other })
  // sản phẩm đã xoá: nhóm riêng, cuối cùng (tên nhóm do giao diện dịch theo key)
  const deleted = items.filter((i) => !hasProduct(i))
  if (deleted.length > 0) {
    groups.push({ key: DELETED_PRODUCT_GROUP_KEY, name: null, items: deleted })
  }
  return groups
}

export const validateStockEdit = (
  item: IMenuItem,
  nextDefault: number,
  reset: boolean,
): {
  error: 'invalid' | 'tooLow' | null
  min: number
  sold: number
  nextCurrent: number
} => {
  const def = item.defaultStock ?? 0
  const cur = item.currentStock ?? 0
  const sold = Math.max(0, def - cur)
  // Không đặt lại: BE báo lỗi khi currentStock > số mới, và cur + (mới - def) không được âm
  const min = Math.max(cur, sold)
  const nextCurrent = reset ? nextDefault : cur + (nextDefault - def)
  if (!Number.isInteger(nextDefault) || nextDefault < 1) {
    return { error: 'invalid', min, sold, nextCurrent }
  }
  if (!reset && nextDefault < min) {
    return { error: 'tooLow', min, sold, nextCurrent }
  }
  return { error: null, min, sold, nextCurrent }
}

export const buildAddMenuItemsPayload = (
  menuSlug: string,
  selected: { product: IProduct; stock: number | null }[],
): IAddMenuItemRequest[] =>
  selected.map(({ product, stock }) => {
    const limited = !!product.isLimit
    return {
      menuSlug,
      productSlug: product.slug,
      productName: product.name,
      defaultStock: limited ? (stock ?? 0) : 0,
      isLimit: limited,
    }
  })

export const getMenuItemPriceLabel = (item: IMenuItem): string | null => {
  const variants = item.product?.variants
  if (!variants?.length) return null
  const prices = variants.map((v) => v.price)
  const min = Math.min(...prices)
  const max = Math.max(...prices)
  return min === max
    ? formatCurrency(min)
    : `${formatCurrency(min)} - ${formatCurrency(max)}`
}

type SpecificMenuData = IApiResponse<IPaginationResponse<ISpecificMenu>>

// Dữ liệu cache ['specific-menu'] có chứa món này không
export const menuHasItem = (data: unknown, menuItemSlug: string): boolean =>
  !!(data as SpecificMenuData | undefined)?.result?.items?.[0]?.menuItems?.some(
    (m) => m.slug === menuItemSlug,
  )

// Ghi món vừa cập nhật vào cache trước khi refetch; BE trả product rút gọn
// (không có variants / catalog) nên chỉ lấy các trường tồn kho / khoá
export const mergeUpdatedMenuItem = (
  data: SpecificMenuData,
  updated: IMenuItem,
): SpecificMenuData => ({
  ...data,
  result: {
    ...data.result,
    items: data.result.items.map((menu) => ({
      ...menu,
      menuItems: menu.menuItems.map((m) =>
        m.slug === updated.slug
          ? {
              ...m,
              isLocked: updated.isLocked,
              defaultStock: updated.defaultStock,
              currentStock: updated.currentStock,
            }
          : m,
      ),
    })),
  },
})

/** Request khoá / mở bán một món: gửi đủ tồn kho mặc định như công tắc ở từng dòng, không đặt lại số còn. */
export const buildLockMenuItemRequest = (
  item: IMenuItem,
  menuSlug: string,
  isLocked: boolean,
): IUpdateMenuItemRequest => ({
  slug: item.slug,
  menuSlug,
  productSlug: item.product.slug,
  productName: item.product.name,
  defaultStock: item.defaultStock ?? 0,
  isLocked,
  isResetCurrentStock: false,
})

/** Món đang chọn chia theo việc sẽ làm; món mất sản phẩm (product null) không khoá / mở được. */
export const splitLockableMenuItems = (
  items: IMenuItem[],
): { toLock: IMenuItem[]; toUnlock: IMenuItem[] } => {
  const lockable = items.filter(hasProduct)
  return {
    toLock: lockable.filter((i) => !i.isLocked),
    toUnlock: lockable.filter((i) => i.isLocked),
  }
}
