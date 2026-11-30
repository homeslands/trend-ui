import { describe, it, expect } from 'vitest'

import { FILTER_VALUE } from '@/constants'
import { ICatalog, IMenuItem } from '@/types'
import {
  buildClientMenuSections,
  filterClientMenuItems,
  getMenuItemPriceInfo,
  isMenuItemAvailable,
  normalizeSearchText,
} from '../client-menu'

interface IItemOptions {
  slug: string
  name: string
  catalog?: { slug: string; name: string } | null
  prices?: number[]
  promotion?: number
  isLocked?: boolean
  isLimit?: boolean
  currentStock?: number | null
  isTopSell?: boolean
  isNew?: boolean
}

function makeItem(options: IItemOptions): IMenuItem {
  const {
    slug,
    name,
    catalog = { slug: 'coffee', name: 'cà phê' },
    prices = [30000],
    promotion,
    isLocked = false,
    isLimit = false,
    currentStock = null,
    isTopSell = false,
    isNew = false,
  } = options
  return {
    slug,
    isLocked,
    currentStock,
    defaultStock: currentStock,
    promotion: promotion ? { value: promotion } : null,
    product: {
      slug: `p-${slug}`,
      name,
      isLimit,
      isTopSell,
      isNew,
      catalog,
      variants: prices.map((price, index) => ({
        slug: `${slug}-v${index}`,
        price,
        size: { name: ['S', 'M', 'L'][index] ?? 'S' },
      })),
    },
  } as unknown as IMenuItem
}

const labels = { topSell: 'Bán chạy', newProduct: 'Món mới', other: 'Món khác' }

describe('normalizeSearchText', () => {
  it('bỏ dấu và chữ đ để gõ không dấu vẫn tìm được', () => {
    expect(normalizeSearchText('  Bạc Xỉu Đá ')).toBe('bac xiu da')
    expect(normalizeSearchText(undefined)).toBe('')
  })
})

describe('isMenuItemAvailable', () => {
  it('món bị khoá là hết hàng', () => {
    expect(isMenuItemAvailable(makeItem({ slug: 'a', name: 'A', isLocked: true }))).toBe(false)
  })

  it('món giới hạn số lượng chỉ còn bán khi tồn kho > 0', () => {
    expect(isMenuItemAvailable(makeItem({ slug: 'a', name: 'A', isLimit: true, currentStock: 0 }))).toBe(false)
    expect(isMenuItemAvailable(makeItem({ slug: 'a', name: 'A', isLimit: true, currentStock: null }))).toBe(false)
    expect(isMenuItemAvailable(makeItem({ slug: 'a', name: 'A', isLimit: true, currentStock: 2 }))).toBe(true)
  })

  it('món không giới hạn thì luôn còn bán', () => {
    expect(isMenuItemAvailable(makeItem({ slug: 'a', name: 'A', currentStock: null }))).toBe(true)
  })
})

describe('getMenuItemPriceInfo', () => {
  it('nhiều size khác giá → có cờ "Từ", giá thấp nhất sau khuyến mãi', () => {
    const info = getMenuItemPriceInfo(makeItem({ slug: 'a', name: 'A', prices: [29000, 39000], promotion: 10 }))
    expect(info).toEqual({ originalMin: 29000, finalMin: 26100, hasMultiplePrices: true, promotionPercent: 10 })
  })

  it('các size cùng giá thì không có cờ "Từ"', () => {
    expect(getMenuItemPriceInfo(makeItem({ slug: 'a', name: 'A', prices: [30000, 30000] }))?.hasMultiplePrices).toBe(false)
  })

  it('món chưa có size nào thì không có giá', () => {
    expect(getMenuItemPriceInfo(makeItem({ slug: 'a', name: 'A', prices: [] }))).toBeNull()
  })
})

describe('filterClientMenuItems', () => {
  const items = [
    makeItem({ slug: 'bac-xiu', name: 'Bạc xỉu', prices: [29000, 39000] }),
    makeItem({ slug: 'tra-dao', name: 'Trà đào cam sả', prices: [45000, 55000] }),
    makeItem({ slug: 'cookie', name: 'Cookie đá xay', prices: [55000], promotion: 20 }),
  ]

  it('không lọc gì thì giữ nguyên', () => {
    expect(filterClientMenuItems(items, { minPrice: FILTER_VALUE.MIN_PRICE, maxPrice: FILTER_VALUE.MAX_PRICE })).toHaveLength(3)
  })

  it('tìm theo tên không dấu', () => {
    expect(filterClientMenuItems(items, { productName: 'tra dao' }).map((i) => i.slug)).toEqual(['tra-dao'])
  })

  it('lọc giá theo giá sau khuyến mãi, giữ món có ít nhất một size trong khoảng', () => {
    const result = filterClientMenuItems(items, { minPrice: 40000, maxPrice: 50000 })
    // Trà đào size M 45k; Cookie 55k giảm 20% = 44k; Bạc xỉu không size nào trong khoảng
    expect(result.map((i) => i.slug)).toEqual(['tra-dao', 'cookie'])
  })
})

describe('buildClientMenuSections', () => {
  const catalogs = [
    { slug: 'tea', name: 'trà' },
    { slug: 'coffee', name: 'cà phê' },
  ] as ICatalog[]

  it('Bán chạy, Món mới đứng đầu rồi tới danh mục theo thứ tự hệ thống; bỏ nhóm rỗng', () => {
    const items = [
      makeItem({ slug: 'cf', name: 'Cà phê', isTopSell: true }),
      makeItem({ slug: 'tr', name: 'Trà', catalog: { slug: 'tea', name: 'trà' } }),
    ]
    const sections = buildClientMenuSections(items, catalogs, labels)
    expect(sections.map((s) => s.id)).toEqual(['top-sell', 'catalog-tea', 'catalog-coffee'])
    expect(sections[0].items.map((i) => i.slug)).toEqual(['cf'])
  })

  it('danh mục chưa có trong danh sách vẫn hiện, xếp sau; món không có danh mục vào nhóm "Món khác"', () => {
    const items = [
      makeItem({ slug: 'cake', name: 'Bánh', catalog: { slug: 'bakery', name: 'bánh' } }),
      makeItem({ slug: 'x', name: 'X', catalog: null }),
      makeItem({ slug: 'cf', name: 'Cà phê' }),
    ]
    const sections = buildClientMenuSections(items, catalogs, labels)
    expect(sections.map((s) => s.id)).toEqual(['catalog-coffee', 'catalog-bakery', 'other'])
  })

  it('chưa tải được danh mục thì lấy theo thứ tự xuất hiện trong menu', () => {
    const items = [
      makeItem({ slug: 'tr', name: 'Trà', catalog: { slug: 'tea', name: 'trà' } }),
      makeItem({ slug: 'cf', name: 'Cà phê' }),
    ]
    expect(buildClientMenuSections(items, undefined, labels).map((s) => s.id)).toEqual(['catalog-tea', 'catalog-coffee'])
  })

  it('món hết hàng xuống cuối nhóm, các món còn lại giữ thứ tự', () => {
    const items = [
      makeItem({ slug: 'a', name: 'A', isLocked: true }),
      makeItem({ slug: 'b', name: 'B' }),
      makeItem({ slug: 'c', name: 'C' }),
    ]
    const [coffee] = buildClientMenuSections(items, catalogs, labels)
    expect(coffee.items.map((i) => i.slug)).toEqual(['b', 'c', 'a'])
  })
})
