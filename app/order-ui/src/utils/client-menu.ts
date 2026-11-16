import { FILTER_VALUE } from '@/constants'
import { ICatalog, IMenuItem } from '@/types'

export const CLIENT_MENU_SECTION = {
  TOP_SELL: 'top-sell',
  NEW: 'new',
  OTHER: 'other',
} as const

export interface IClientMenuSection {
  id: string
  title: string
  items: IMenuItem[]
}

export interface IClientMenuSectionLabels {
  topSell: string
  newProduct: string
  other: string
}

export interface IClientMenuFilter {
  productName?: string
  minPrice?: number
  maxPrice?: number
}

export interface IMenuItemPriceInfo {
  originalMin: number
  finalMin: number
  /** Các size có giá khác nhau → hiển thị "Từ …" */
  hasMultiplePrices: boolean
  promotionPercent: number
}

/** Viết hoa chữ đầu, giữ nguyên phần còn lại (không hạ chữ của tên riêng như capitalizeFirstLetter). */
export function upperFirst(value?: string | null): string {
  return value ? value.charAt(0).toUpperCase() + value.slice(1) : ''
}

/** Bỏ dấu tiếng Việt để khách gõ "bac xiu" vẫn ra "Bạc xỉu". */
export function normalizeSearchText(value?: string | null): string {
  return (value ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim()
}

/** Giữ đúng điều kiện cũ: không bị khoá và (không giới hạn số lượng hoặc còn hàng). */
export function isMenuItemAvailable(item: IMenuItem): boolean {
  if (item.isLocked) return false
  return !item.product?.isLimit || (item.currentStock ?? 0) > 0
}

export function getPromotionPercent(item: IMenuItem): number {
  const value = item.promotion?.value ?? 0
  return value > 0 ? value : 0
}

export function applyPromotionPercent(price: number, percent: number): number {
  return percent > 0 ? price * (1 - percent / 100) : price
}

export function getMenuItemPriceInfo(item: IMenuItem): IMenuItemPriceInfo | null {
  const variants = item.product?.variants ?? []
  if (variants.length === 0) return null

  const prices = variants.map((variant) => variant.price)
  const min = Math.min(...prices)
  const max = Math.max(...prices)
  const promotionPercent = getPromotionPercent(item)

  return {
    originalMin: min,
    finalMin: applyPromotionPercent(min, promotionPercent),
    hasMultiplePrices: min !== max,
    promotionPercent,
  }
}

export function hasActivePriceFilter(filter: IClientMenuFilter): boolean {
  return (
    (filter.minPrice ?? FILTER_VALUE.MIN_PRICE) > FILTER_VALUE.MIN_PRICE ||
    (filter.maxPrice ?? FILTER_VALUE.MAX_PRICE) < FILTER_VALUE.MAX_PRICE
  )
}

/**
 * Lọc tại máy khách (menu đã tải đủ một lần): tên món không phân biệt dấu,
 * giá tính sau khuyến mãi — món nào có ít nhất một size nằm trong khoảng thì giữ.
 */
export function filterClientMenuItems(
  items: IMenuItem[],
  filter: IClientMenuFilter,
): IMenuItem[] {
  const keyword = normalizeSearchText(filter.productName)
  const priceActive = hasActivePriceFilter(filter)
  const min = filter.minPrice ?? FILTER_VALUE.MIN_PRICE
  const max = filter.maxPrice ?? FILTER_VALUE.MAX_PRICE

  return items.filter((item) => {
    if (keyword && !normalizeSearchText(item.product?.name).includes(keyword)) {
      return false
    }
    if (priceActive) {
      const percent = getPromotionPercent(item)
      return (item.product?.variants ?? []).some((variant) => {
        const price = applyPromotionPercent(variant.price, percent)
        return price >= min && price <= max
      })
    }
    return true
  })
}

/** Món còn bán lên trước, giữ nguyên thứ tự gốc trong từng nhóm. */
export function sortAvailableFirst(items: IMenuItem[]): IMenuItem[] {
  return [...items].sort(
    (a, b) => Number(!isMenuItemAvailable(a)) - Number(!isMenuItemAvailable(b)),
  )
}

/**
 * Chia menu thành các nhóm cố định: Bán chạy, Món mới, rồi từng danh mục theo thứ tự
 * danh mục của hệ thống (danh mục chưa có trong danh sách thì xếp sau, theo thứ tự xuất hiện).
 * Thứ tự nhóm không phụ thuộc số món, nên không nhảy khi lọc hay tìm kiếm.
 */
export function buildClientMenuSections(
  items: IMenuItem[],
  catalogs: ICatalog[] | undefined,
  labels: IClientMenuSectionLabels,
): IClientMenuSection[] {
  const catalogOrder: { slug: string; name: string }[] = (catalogs ?? []).map((catalog) => ({
    slug: catalog.slug,
    name: catalog.name,
  }))
  const knownSlugs = new Set(catalogOrder.map((catalog) => catalog.slug))
  for (const item of items) {
    const catalog = item.product?.catalog
    if (catalog?.slug && !knownSlugs.has(catalog.slug)) {
      knownSlugs.add(catalog.slug)
      catalogOrder.push({ slug: catalog.slug, name: catalog.name })
    }
  }

  const sections: IClientMenuSection[] = [
    {
      id: CLIENT_MENU_SECTION.TOP_SELL,
      title: labels.topSell,
      items: items.filter((item) => item.product?.isTopSell),
    },
    {
      id: CLIENT_MENU_SECTION.NEW,
      title: labels.newProduct,
      items: items.filter((item) => item.product?.isNew),
    },
    ...catalogOrder.map((catalog) => ({
      id: `catalog-${catalog.slug}`,
      title: catalog.name,
      items: items.filter((item) => item.product?.catalog?.slug === catalog.slug),
    })),
    {
      id: CLIENT_MENU_SECTION.OTHER,
      title: labels.other,
      items: items.filter((item) => !item.product?.catalog?.slug),
    },
  ]

  return sections
    .filter((section) => section.items.length > 0)
    .map((section) => ({ ...section, items: sortAvailableFirst(section.items) }))
}
