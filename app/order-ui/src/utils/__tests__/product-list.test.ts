import { afterEach, describe, expect, it, vi } from 'vitest'

import type { IProduct } from '@/types'

import {
  filterProducts,
  foldText,
  getCatalogOptions,
  getFlagCounts,
  getHighlightSegments,
  getProductListPath,
  getProductListQuery,
  parseProductListParams,
  PRODUCT_FLAGS,
  productHasFlag,
  rememberProductListQuery,
  type ProductListState,
  sortProducts,
  writeProductListParams,
} from '../product-list'

const make = (o: Partial<IProduct> & { name: string }): IProduct =>
  ({
    slug: o.name,
    description: '',
    image: 'a.png',
    catalog: cat('ca-phe', 'Cà phê'),
    variants: [{ slug: 'v' }],
    createdAt: '2024-01-01T00:00:00Z',
    saleQuantityHistory: 0,
    isLimit: false,
    isTopSell: false,
    isNew: false,
    isCombo: false,
    isGift: false,
    ...o,
  }) as unknown as IProduct

const cat = (slug: string, name: string) =>
  ({ slug, name }) as unknown as IProduct['catalog']

const base: ProductListState = {
  search: '',
  catalog: null,
  flags: [],
  sort: 'new',
}
const st = (o: Partial<ProductListState>): ProductListState => ({
  ...base,
  ...o,
})

describe('foldText', () => {
  it('strips diacritics, maps đ and lowercases', () => {
    expect(foldText('Cà Phê Đỗ')).toBe('ca phe do')
    expect(foldText('Đ')).toBe('d')
  })
})

describe('getHighlightSegments', () => {
  it('highlights accent-insensitive match in original text', () => {
    expect(getHighlightSegments('Cà phê sữa đá', 'ca phe')).toEqual([
      { text: 'Cà phê', match: true },
      { text: ' sữa đá', match: false },
    ])
  })
  it('matches do against Đỗ', () => {
    expect(getHighlightSegments('Đỗ xanh', 'do')).toEqual([
      { text: 'Đỗ', match: true },
      { text: ' xanh', match: false },
    ])
  })
  it('handles NFD source text', () => {
    const nfd = 'Cà phê sua'
    expect(getHighlightSegments(nfd, 'ca phe')).toEqual([
      { text: 'Cà phê', match: true },
      { text: ' sua', match: false },
    ])
  })
  it('matches every non-overlapping occurrence', () => {
    expect(getHighlightSegments('aaaa', 'aa')).toEqual([
      { text: 'aa', match: true },
      { text: 'aa', match: true },
    ])
    expect(getHighlightSegments('Trà trà TRÀ', 'tra')).toEqual([
      { text: 'Trà', match: true },
      { text: ' ', match: false },
      { text: 'trà', match: true },
      { text: ' ', match: false },
      { text: 'TRÀ', match: true },
    ])
  })
  it('returns one unmatched segment for blank query or no match', () => {
    expect(getHighlightSegments('Cà phê', '')).toEqual([
      { text: 'Cà phê', match: false },
    ])
    expect(getHighlightSegments('Cà phê', '   ')).toEqual([
      { text: 'Cà phê', match: false },
    ])
    expect(getHighlightSegments('Cà phê', 'xyz')).toEqual([
      { text: 'Cà phê', match: false },
    ])
  })
})

describe('productHasFlag', () => {
  it('handles noPrice / noImage and boolean flags', () => {
    const p = make({ name: 'a', variants: [], image: '', isCombo: true })
    expect(productHasFlag(p, 'noPrice')).toBe(true)
    expect(productHasFlag(p, 'noImage')).toBe(true)
    expect(productHasFlag(p, 'isCombo')).toBe(true)
    expect(productHasFlag(p, 'isGift')).toBe(false)
    expect(productHasFlag(p, 'isCustomPrice')).toBe(false)
  })
  it('has fixed flag order', () => {
    expect([...PRODUCT_FLAGS]).toEqual([
      'noPrice',
      'noImage',
      'isLimit',
      'isTopSell',
      'isNew',
      'isCombo',
      'isGift',
      'isCustomPrice',
    ])
  })
})

describe('filterProducts', () => {
  const list = [
    make({ name: 'Cà phê sữa', description: 'Đậm đà' }),
    make({
      name: 'Trà đào',
      description: null as unknown as string,
      catalog: cat('tra', 'Trà'),
      isNew: true,
      image: '',
    }),
    make({
      name: 'Bánh',
      description: 'ăn kèm ca phe',
      catalog: null as unknown as IProduct['catalog'],
      isNew: true,
      variants: [],
    }),
  ]
  it('searches name or description, accent-insensitive, null-safe', () => {
    expect(
      filterProducts(list, st({ search: 'ca phe' })).map((p) => p.name),
    ).toEqual(['Cà phê sữa', 'Bánh'])
    expect(
      filterProducts(list, st({ search: 'dam da' })).map((p) => p.name),
    ).toEqual(['Cà phê sữa'])
  })
  it('filters by catalog; null catalog never matches', () => {
    expect(
      filterProducts(list, st({ catalog: 'tra' })).map((p) => p.name),
    ).toEqual(['Trà đào'])
  })
  it('ANDs flags', () => {
    expect(filterProducts(list, st({ flags: ['isNew'] }))).toHaveLength(2)
    expect(
      filterProducts(list, st({ flags: ['isNew', 'noImage'] })).map(
        (p) => p.name,
      ),
    ).toEqual(['Trà đào'])
    expect(
      filterProducts(list, st({ flags: ['noPrice'] })).map((p) => p.name),
    ).toEqual(['Bánh'])
  })
  it('skip ignores catalog or one flag', () => {
    const s = st({ catalog: 'tra', flags: ['isNew', 'noImage'] })
    expect(filterProducts(list, s, { catalog: true })).toHaveLength(1)
    expect(filterProducts(list, s, { flag: 'noImage' })).toHaveLength(1)
    expect(
      filterProducts(list, s, { catalog: true, flag: 'noImage' }),
    ).toHaveLength(2)
  })
})

describe('counts', () => {
  const list = [
    make({ name: 'A', isNew: true }),
    make({ name: 'B', catalog: cat('tra', 'Trà'), isNew: true }),
    make({ name: 'C', catalog: cat('banh', 'Bánh') }),
    make({ name: 'D', catalog: null as unknown as IProduct['catalog'] }),
  ]
  it('getCatalogOptions counts by search+flags, ignoring catalog, sorted vi', () => {
    expect(getCatalogOptions(list, st({}))).toEqual([
      { slug: 'banh', name: 'Bánh', count: 1 },
      { slug: 'ca-phe', name: 'Cà phê', count: 1 },
      { slug: 'tra', name: 'Trà', count: 1 },
    ])
    expect(
      getCatalogOptions(list, st({ flags: ['isNew'], catalog: 'tra' })),
    ).toEqual([
      { slug: 'banh', name: 'Bánh', count: 0 },
      { slug: 'ca-phe', name: 'Cà phê', count: 1 },
      { slug: 'tra', name: 'Trà', count: 1 },
    ])
  })
  it('getFlagCounts ignores own flag only', () => {
    const c = getFlagCounts(list, st({ flags: ['isNew'], catalog: 'tra' }))
    expect(c.isNew).toBe(1)
    expect(c.isCombo).toBe(0)
    expect(c.noImage).toBe(0)
    const all = getFlagCounts(list, st({}))
    expect(all.isNew).toBe(2)
    expect(Object.keys(all)).toEqual([...PRODUCT_FLAGS])
  })
})

describe('sortProducts', () => {
  const list = [
    make({
      name: 'Trà',
      createdAt: '2024-01-02T00:00:00Z',
      saleQuantityHistory: 5,
    }),
    make({
      name: 'Bánh',
      createdAt: '2024-03-01T00:00:00Z',
      saleQuantityHistory: 1,
    }),
    make({
      name: 'Đá',
      createdAt: '2024-02-01T00:00:00Z',
      saleQuantityHistory: 9,
    }),
  ]
  it('sorts three ways without mutating', () => {
    const copy = [...list]
    expect(sortProducts(list, 'new').map((p) => p.name)).toEqual([
      'Bánh',
      'Đá',
      'Trà',
    ])
    expect(sortProducts(list, 'az').map((p) => p.name)).toEqual([
      'Bánh',
      'Đá',
      'Trà',
    ])
    expect(sortProducts(list, 'sold').map((p) => p.name)).toEqual([
      'Đá',
      'Trà',
      'Bánh',
    ])
    expect(list).toEqual(copy)
  })
})

describe('URL params', () => {
  it('parses defaults from empty', () => {
    expect(parseProductListParams(new URLSearchParams())).toEqual(base)
  })
  it('parses values and ignores unknown ones', () => {
    const p = new URLSearchParams(
      'productSearch=ca&productCatalog=tra&productFilters=isNew,bogus,noPrice&productSort=zzz',
    )
    expect(parseProductListParams(p)).toEqual({
      search: 'ca',
      catalog: 'tra',
      flags: ['noPrice', 'isNew'],
      sort: 'new',
    })
    expect(
      parseProductListParams(new URLSearchParams('productSort=sold')).sort,
    ).toBe('sold')
  })
  it('writes non-default values, keeps other params, returns a copy', () => {
    const src = new URLSearchParams('tab=product&subTab=product')
    const out = writeProductListParams(
      src,
      st({
        search: 'ca',
        catalog: 'tra',
        flags: ['isNew', 'noPrice'],
        sort: 'az',
      }),
    )
    expect(out).not.toBe(src)
    expect(src.toString()).toBe('tab=product&subTab=product')
    expect(out.get('tab')).toBe('product')
    expect(out.get('subTab')).toBe('product')
    expect(out.get('productSearch')).toBe('ca')
    expect(out.get('productCatalog')).toBe('tra')
    expect(out.get('productFilters')).toBe('noPrice,isNew')
    expect(out.get('productSort')).toBe('az')
  })
  it('drops default params', () => {
    const src = new URLSearchParams(
      'tab=x&productSearch=a&productCatalog=b&productFilters=isNew&productSort=az',
    )
    const out = writeProductListParams(src, base)
    expect(out.toString()).toBe('tab=x')
  })
})

describe('regressions', () => {
  it('query with diacritics highlights the match', () => {
    expect(getHighlightSegments('Cà phê sữa đá', 'cà phê')).toEqual([
      { text: 'Cà phê', match: true },
      { text: ' sữa đá', match: false },
    ])
  })
  it('includes trailing combining mark in the match segment', () => {
    expect(getHighlightSegments('Cafe\u0301 x', 'cafe')).toEqual([
      { text: 'Cafe\u0301', match: true },
      { text: ' x', match: false },
    ])
  })
  it('catalog with null name does not crash', () => {
    const p = make({
      name: 'A',
      catalog: { slug: 'zz', name: null } as unknown as IProduct['catalog'],
    })
    const q = make({ name: 'B' })
    expect(getCatalogOptions([p, q], st({}))).toEqual([
      { slug: 'ca-phe', name: 'Cà phê', count: 1 },
      { slug: 'zz', name: 'zz', count: 1 },
    ])
  })
  it('whitespace-only search is not written; search is trimmed', () => {
    expect(
      writeProductListParams(
        new URLSearchParams('productSearch=x'),
        st({ search: '   ' }),
      ).has('productSearch'),
    ).toBe(false)
    expect(
      writeProductListParams(new URLSearchParams(), st({ search: ' ca ' })).get(
        'productSearch',
      ),
    ).toBe('ca')
  })
  it('trims flags when parsing productFilters', () => {
    expect(
      parseProductListParams(
        new URLSearchParams('productFilters=isNew, noPrice'),
      ).flags,
    ).toEqual(['noPrice', 'isNew'])
  })
})

describe('filterProducts fold cache', () => {
  it('re-folds when the same product object gets a new name / description', () => {
    const p = make({ name: 'Trà vải', description: 'thơm' })
    expect(filterProducts([p], st({ search: 'tra' }))).toHaveLength(1)
    p.name = 'Cà phê'
    expect(filterProducts([p], st({ search: 'tra' }))).toHaveLength(0)
    expect(filterProducts([p], st({ search: 'ca phe' }))).toHaveLength(1)
    p.description = 'Đậm'
    expect(filterProducts([p], st({ search: 'dam' }))).toHaveLength(1)
  })
})

describe('remembered list query', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    sessionStorage.clear()
  })

  it('remembers, reads back and builds the list path', () => {
    expect(getProductListQuery()).toBe('')
    expect(getProductListPath()).toBe('/system/menu-and-product-management?tab=product')
    rememberProductListQuery('productSearch=ca&productSort=az')
    expect(getProductListQuery()).toBe('productSearch=ca&productSort=az')
    expect(getProductListPath()).toBe(
      '/system/menu-and-product-management?tab=product&productSearch=ca&productSort=az',
    )
  })

  it('an empty query forgets the previous one', () => {
    rememberProductListQuery('productSearch=ca')
    rememberProductListQuery('')
    expect(getProductListQuery()).toBe('')
    expect(getProductListPath()).toBe('/system/menu-and-product-management?tab=product')
  })

  it('blocked storage falls back to the plain list path without throwing', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    expect(() => rememberProductListQuery('productSearch=ca')).not.toThrow()
    expect(() => rememberProductListQuery('')).not.toThrow()
    expect(getProductListQuery()).toBe('')
    expect(getProductListPath()).toBe('/system/menu-and-product-management?tab=product')
  })
})
