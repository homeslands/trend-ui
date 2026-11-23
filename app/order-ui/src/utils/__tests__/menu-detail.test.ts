import { describe, it, expect } from 'vitest'

import { ICatalog, IMenuItem, IProduct } from '@/types'
import {
  DELETED_PRODUCT_GROUP_KEY,
  buildAddMenuItemsPayload,
  buildLockMenuItemRequest,
  splitLockableMenuItems,
  countMenuItems,
  filterMenuItems,
  getMenuItemPriceLabel,
  getMenuItemStockState,
  groupMenuItemsByCatalog,
  hasProduct,
  menuHasItem,
  mergeUpdatedMenuItem,
  normalizeSearch,
  validateStockEdit,
} from '../menu-detail'

type ItemOpts = {
  name?: string
  isLimit?: boolean
  cur?: number | null
  def?: number | null
  locked?: boolean
  catalog?: string | null
  prices?: number[]
}

const mk = (o: ItemOpts = {}): IMenuItem =>
  ({
    slug: `i-${o.name ?? 'x'}`,
    currentStock: o.cur === undefined ? null : o.cur,
    defaultStock: o.def === undefined ? null : o.def,
    isLocked: o.locked ?? false,
    product: {
      slug: `p-${o.name ?? 'x'}`,
      name: o.name ?? 'x',
      isLimit: o.isLimit ?? false,
      variants: (o.prices ?? []).map((price) => ({ price })),
      catalog: o.catalog ? { slug: o.catalog, name: o.catalog } : undefined,
    },
  }) as unknown as IMenuItem

const cat = (slug: string) => ({ slug, name: slug }) as unknown as ICatalog

describe('getMenuItemStockState', () => {
  it('unlimited when product not limited, even with null stock', () => {
    expect(getMenuItemStockState(mk())).toBe('unlimited')
    expect(getMenuItemStockState(mk({ cur: 0, def: 10 }))).toBe('unlimited')
  })
  it('out when limited and cur is 0', () => {
    expect(getMenuItemStockState(mk({ isLimit: true, cur: 0, def: 10 }))).toBe('out')
  })
  it('low at ratio <= 0.25', () => {
    expect(getMenuItemStockState(mk({ isLimit: true, cur: 5, def: 20 }))).toBe('low')
    expect(getMenuItemStockState(mk({ isLimit: true, cur: 6, def: 20 }))).toBe('ok')
  })
  it('ok otherwise; null stock on limited is treated as ok-safe', () => {
    expect(getMenuItemStockState(mk({ isLimit: true, cur: 20, def: 20 }))).toBe('ok')
    expect(getMenuItemStockState(mk({ isLimit: true, cur: null, def: null }))).toBe('ok')
  })
})

describe('normalizeSearch', () => {
  it('strips diacritics, lowercases, trims', () => {
    expect(normalizeSearch('  Cà Phê Sữa ')).toBe('ca phe sua')
    expect(normalizeSearch('Đá')).toBe('da')
  })
})

describe('filterMenuItems / countMenuItems', () => {
  const items = [
    mk({ name: 'Cà phê sữa', isLimit: true, cur: 20, def: 20 }),
    mk({ name: 'Trà', isLimit: true, cur: 2, def: 20 }),
    mk({ name: 'Bánh', isLimit: true, cur: 0, def: 20, locked: true }),
    mk({ name: 'Nước' }),
  ]
  it('search ca phe matches Cà phê sữa', () => {
    expect(filterMenuItems(items, 'all', 'ca phe').map((i) => i.product.name)).toEqual(['Cà phê sữa'])
  })
  it('low includes out', () => {
    expect(filterMenuItems(items, 'low', '').map((i) => i.product.name)).toEqual(['Trà', 'Bánh'])
  })
  it('limited and locked', () => {
    expect(filterMenuItems(items, 'limited', '')).toHaveLength(3)
    expect(filterMenuItems(items, 'locked', '')).toHaveLength(1)
  })
  it('counts', () => {
    expect(countMenuItems(items)).toEqual({ all: 4, low: 2, limited: 3, locked: 1 })
  })
})

describe('groupMenuItemsByCatalog', () => {
  it('orders by catalogs, drops empty, puts unmatched/missing into other', () => {
    const a = mk({ name: 'a', catalog: 'c2' })
    const b = mk({ name: 'b', catalog: 'c1' })
    const c = mk({ name: 'c', catalog: 'zzz' })
    const d = mk({ name: 'd' })
    const groups = groupMenuItemsByCatalog([a, b, c, d], [cat('c1'), cat('c2'), cat('c3')])
    expect(groups.map((g) => g.key)).toEqual(['c1', 'c2', 'other'])
    expect(groups[2]).toMatchObject({ name: null, items: [c, d] })
    expect(groups[0].name).toBe('c1')
  })
  it('no other group when all matched', () => {
    expect(groupMenuItemsByCatalog([mk({ catalog: 'c1' })], [cat('c1')])).toHaveLength(1)
  })
})

// Món của sản phẩm đã xoá: BE trả product null (dữ liệu cũ, xoá mềm)
const deleted = (slug: string, o: { locked?: boolean } = {}): IMenuItem =>
  ({
    slug,
    product: null,
    defaultStock: null,
    currentStock: null,
    isLocked: o.locked ?? false,
  }) as unknown as IMenuItem

describe('menu items whose product is null (deleted product)', () => {
  const items = [
    mk({ name: 'Cà phê', isLimit: true, cur: 2, def: 20, catalog: 'c1' }),
    deleted('gone-1', { locked: true }),
    mk({ name: 'Trà', catalog: 'zzz' }),
    deleted('gone-2'),
  ]

  it('hasProduct is false only for a null product', () => {
    expect(hasProduct(items[0])).toBe(true)
    expect(hasProduct(items[1])).toBe(false)
  })

  it('getMenuItemStockState / getMenuItemPriceLabel do not throw', () => {
    expect(getMenuItemStockState(items[1])).toBe('unlimited')
    expect(getMenuItemPriceLabel(items[1])).toBeNull()
  })

  it('never match a non-empty search', () => {
    expect(filterMenuItems(items, 'all', 'a').map((i) => i.slug)).toEqual([
      'i-Cà phê',
      'i-Trà',
    ])
  })

  it('are left out of the low / limited / locked chips (even when locked) but counted in all', () => {
    expect(filterMenuItems(items, 'low', '')).toHaveLength(1)
    expect(filterMenuItems(items, 'limited', '')).toHaveLength(1)
    expect(filterMenuItems(items, 'locked', '')).toEqual([])
    expect(filterMenuItems(items, 'all', '')).toHaveLength(4)
    expect(countMenuItems(items)).toEqual({
      all: 4,
      low: 1,
      limited: 1,
      locked: 0,
    })
  })

  it('go into their own group, after "other"', () => {
    const groups = groupMenuItemsByCatalog(items, [cat('c1')])
    expect(groups.map((g) => g.key)).toEqual([
      'c1',
      'other',
      DELETED_PRODUCT_GROUP_KEY,
    ])
    expect(groups[1].items.map((i) => i.slug)).toEqual(['i-Trà'])
    expect(groups[2]).toMatchObject({
      name: null,
      items: [items[1], items[3]],
    })
  })

  it('no deleted group when every item has a product', () => {
    expect(
      groupMenuItemsByCatalog([mk({ catalog: 'c1' })], [cat('c1')]).map(
        (g) => g.key,
      ),
    ).toEqual(['c1'])
  })
})

describe('validateStockEdit', () => {
  const item = mk({ isLimit: true, cur: 8, def: 30 })
  it('blocks below sold without reset (min = sold)', () => {
    expect(validateStockEdit(item, 20, false)).toEqual({ error: 'tooLow', min: 22, sold: 22, nextCurrent: -2 })
  })
  it('blocks below current stock without reset (BE rejects currentStock > new)', () => {
    expect(
      validateStockEdit(mk({ isLimit: true, cur: 25, def: 30 }), 10, false),
    ).toEqual({ error: 'tooLow', min: 25, sold: 5, nextCurrent: 5 })
  })
  it('allows equal min', () => {
    expect(validateStockEdit(item, 22, false)).toMatchObject({ error: null, min: 22, nextCurrent: 0 })
  })
  it('allows above min without reset', () => {
    expect(validateStockEdit(item, 25, false)).toEqual({ error: null, min: 22, sold: 22, nextCurrent: 3 })
  })
  it('allows with reset', () => {
    expect(validateStockEdit(item, 20, true)).toEqual({ error: null, min: 22, sold: 22, nextCurrent: 20 })
    expect(
      validateStockEdit(mk({ isLimit: true, cur: 25, def: 30 }), 10, true),
    ).toMatchObject({ error: null, nextCurrent: 10 })
  })
  it('blocks invalid values', () => {
    for (const v of [NaN, 0, 2.5, -1]) {
      expect(validateStockEdit(item, v, true).error).toBe('invalid')
    }
  })
  it('sold min 0', () => {
    expect(validateStockEdit(mk({ isLimit: true, cur: 10, def: 5 }), 5, false).sold).toBe(0)
  })
})

describe('buildAddMenuItemsPayload', () => {
  it('limited sends isLimit true with stock; unlimited sends false and 0', () => {
    const lim = { slug: 'p1', name: 'P1', isLimit: true } as unknown as IProduct
    const unl = { slug: 'p2', name: 'P2', isLimit: false } as unknown as IProduct
    expect(
      buildAddMenuItemsPayload('m', [
        { product: lim, stock: 20 },
        { product: unl, stock: 5 },
      ]),
    ).toEqual([
      { menuSlug: 'm', productSlug: 'p1', productName: 'P1', defaultStock: 20, isLimit: true },
      { menuSlug: 'm', productSlug: 'p2', productName: 'P2', defaultStock: 0, isLimit: false },
    ])
  })
})

describe('getMenuItemPriceLabel', () => {
  it('null without variants', () => {
    expect(getMenuItemPriceLabel(mk())).toBeNull()
  })
  it('single and range', () => {
    expect(getMenuItemPriceLabel(mk({ prices: [10000] }))).toBe('10,000 đ')
    expect(getMenuItemPriceLabel(mk({ prices: [30000, 10000] }))).toBe('10,000 đ - 30,000 đ')
  })
})

describe('mergeUpdatedMenuItem / menuHasItem', () => {
  const old = {
    result: {
      items: [
        {
          slug: 'm1',
          menuItems: [
            { slug: 'a', isLocked: false, defaultStock: 30, currentStock: 8, product: { slug: 'p1', variants: [{ price: 1 }] } },
            { slug: 'b', isLocked: false, defaultStock: 10, currentStock: 10, product: { slug: 'p2' } },
          ],
        },
      ],
    },
  }
  const updated = {
    slug: 'a',
    isLocked: true,
    defaultStock: 40,
    currentStock: 18,
    product: { slug: 'p1' },
  } as unknown as IMenuItem

  it('menuHasItem finds the item slug in the first menu', () => {
    expect(menuHasItem(old, 'a')).toBe(true)
    expect(menuHasItem(old, 'zz')).toBe(false)
    expect(menuHasItem(undefined, 'a')).toBe(false)
  })

  it('replaces stock / lock fields of that item only and keeps the old product', () => {
    const next = mergeUpdatedMenuItem(old as never, updated)
    const [a, b] = next.result.items[0].menuItems
    expect(a).toMatchObject({ slug: 'a', isLocked: true, defaultStock: 40, currentStock: 18 })
    expect(a.product).toBe(old.result.items[0].menuItems[0].product)
    expect(b).toBe(old.result.items[0].menuItems[1])
    // không sửa dữ liệu cũ
    expect(old.result.items[0].menuItems[0].isLocked).toBe(false)
  })
})

describe('bulk lock helpers', () => {
  it('buildLockMenuItemRequest keeps the default stock and does not reset the current stock', () => {
    const item = mk({ name: 'cold', isLimit: true, def: 30, cur: 5 })
    expect(buildLockMenuItemRequest(item, 'm1', true)).toEqual({
      slug: 'i-cold',
      menuSlug: 'm1',
      productSlug: 'p-cold',
      productName: 'cold',
      defaultStock: 30,
      isLocked: true,
      isResetCurrentStock: false,
    })
    // không giới hạn: defaultStock null → 0 như công tắc ở từng dòng
    expect(buildLockMenuItemRequest(mk({ name: 'cf' }), 'm1', false)).toMatchObject({
      defaultStock: 0,
      isLocked: false,
    })
  })

  it('splitLockableMenuItems: items to lock (on sale) / to unlock (locked); deleted products are left out', () => {
    const a = mk({ name: 'a' })
    const b = mk({ name: 'b', locked: true })
    const c = mk({ name: 'c' })
    const gone = { ...mk({ name: 'gone' }), product: null } as unknown as IMenuItem
    const { toLock, toUnlock } = splitLockableMenuItems([a, b, gone, c])
    expect(toLock.map((i) => i.slug)).toEqual(['i-a', 'i-c'])
    expect(toUnlock.map((i) => i.slug)).toEqual(['i-b'])
  })
})
