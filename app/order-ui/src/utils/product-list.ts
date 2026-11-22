import { ROUTE } from '@/constants'
import type { IProduct } from '@/types'

import { hasNoPrice } from './create-product-wizard'

export type ProductFlag =
  | 'noPrice'
  | 'noImage'
  | 'isLimit'
  | 'isTopSell'
  | 'isNew'
  | 'isCombo'
  | 'isGift'
  | 'isCustomPrice'

export const PRODUCT_FLAGS: readonly ProductFlag[] = [
  'noPrice',
  'noImage',
  'isLimit',
  'isTopSell',
  'isNew',
  'isCombo',
  'isGift',
  'isCustomPrice',
]

export type ProductSort = 'new' | 'az' | 'sold'

export type ProductListState = {
  search: string
  catalog: string | null
  flags: ProductFlag[]
  sort: ProductSort
}

const COMBINING_MARKS = /[̀-ͯ]/g

// Gấp một chuỗi bất kỳ (không NFC) — mỗi ký tự có thể ra 0..n ký tự
const foldChar = (ch: string): string =>
  ch
    .normalize('NFD')
    .replace(COMBINING_MARKS, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()

// NFC, bỏ dấu, đ/Đ → d, chữ thường
export const foldText = (s: string): string => {
  let out = ''
  for (const ch of (s ?? '').normalize('NFC')) out += foldChar(ch)
  return out
}

export const getHighlightSegments = (
  text: string,
  query: string,
): { text: string; match: boolean }[] => {
  const source = text ?? ''
  const q = foldText((query ?? '').trim())
  if (!q || !source) return [{ text: source, match: false }]

  // Bảng ánh xạ: mỗi ký tự của bản đã gấp -> vị trí ký tự gốc
  let folded = ''
  const origIndex: number[] = []
  const foldedLen: number[] = [] // độ dài gấp của từng ký tự gốc
  for (let i = 0; i < source.length; i++) {
    const f = foldChar(source[i])
    foldedLen.push(f.length)
    for (let k = 0; k < f.length; k++) origIndex.push(i)
    folded += f
  }

  const segments: { text: string; match: boolean }[] = []
  let cursor = 0
  let from = 0
  while (from <= folded.length - q.length) {
    const at = folded.indexOf(q, from)
    if (at === -1) break
    const start = origIndex[at]
    let end = origIndex[at + q.length - 1] + 1
    // gom dấu kết hợp đứng sau (gấp ra rỗng)
    while (end < source.length && foldedLen[end] === 0) end++
    if (start > cursor) {
      segments.push({ text: source.slice(cursor, start), match: false })
    }
    segments.push({ text: source.slice(start, end), match: true })
    cursor = end
    from = at + q.length
  }
  if (!segments.length) return [{ text: source, match: false }]
  if (cursor < source.length) {
    segments.push({ text: source.slice(cursor), match: false })
  }
  return segments
}

export const productHasFlag = (p: IProduct, f: ProductFlag): boolean => {
  switch (f) {
    case 'noPrice':
      return hasNoPrice(p)
    case 'noImage':
      return !p.image
    default:
      return Boolean(p[f])
  }
}

// Bản gấp của tên / mô tả theo từng object món → mỗi lần gõ không phải gấp lại
// (một lần gõ chạy filterProducts ~10 lượt để đếm chip). Giữ bản gốc để phát hiện đổi chuỗi.
type FoldedFields = { name: string; description: string; rawName: string; rawDesc: string }
const foldCache = new WeakMap<IProduct, FoldedFields>()

const getFolded = (p: IProduct): FoldedFields => {
  const rawName = p.name ?? ''
  const rawDesc = p.description ?? ''
  const hit = foldCache.get(p)
  if (hit && hit.rawName === rawName && hit.rawDesc === rawDesc) return hit
  const entry = { name: foldText(rawName), description: foldText(rawDesc), rawName, rawDesc }
  foldCache.set(p, entry)
  return entry
}

const matchesSearch = (p: IProduct, foldedQuery: string): boolean => {
  if (!foldedQuery) return true
  const f = getFolded(p)
  return f.name.includes(foldedQuery) || f.description.includes(foldedQuery)
}

export const filterProducts = (
  products: IProduct[],
  s: ProductListState,
  skip?: { catalog?: boolean; flag?: ProductFlag },
): IProduct[] => {
  const q = foldText((s.search ?? '').trim())
  const flags = s.flags.filter((f) => f !== skip?.flag)
  return products.filter((p) => {
    if (!matchesSearch(p, q)) return false
    if (!skip?.catalog && s.catalog && p.catalog?.slug !== s.catalog) {
      return false
    }
    return flags.every((f) => productHasFlag(p, f))
  })
}

export const getCatalogOptions = (
  products: IProduct[],
  s: ProductListState,
): { slug: string; name: string; count: number }[] => {
  const map = new Map<string, { slug: string; name: string; count: number }>()
  for (const p of products) {
    if (p.catalog?.slug && !map.has(p.catalog.slug)) {
      map.set(p.catalog.slug, {
        slug: p.catalog.slug,
        name: p.catalog.name ?? p.catalog.slug,
        count: 0,
      })
    }
  }
  for (const p of filterProducts(products, s, { catalog: true })) {
    const entry = p.catalog?.slug ? map.get(p.catalog.slug) : undefined
    if (entry) entry.count++
  }
  return [...map.values()].sort((a, b) => a.name.localeCompare(b.name, 'vi'))
}

export const getFlagCounts = (
  products: IProduct[],
  s: ProductListState,
): Record<ProductFlag, number> => {
  const counts = {} as Record<ProductFlag, number>
  for (const f of PRODUCT_FLAGS) {
    counts[f] = filterProducts(products, s, { flag: f }).filter((p) =>
      productHasFlag(p, f),
    ).length
  }
  return counts
}

const time = (v: string | undefined): number => {
  const t = v ? new Date(v).getTime() : 0
  return Number.isNaN(t) ? 0 : t
}

export const sortProducts = (
  products: IProduct[],
  sort: ProductSort,
): IProduct[] => {
  const copy = [...products]
  switch (sort) {
    case 'az':
      return copy.sort((a, b) =>
        (a.name ?? '').localeCompare(b.name ?? '', 'vi'),
      )
    case 'sold':
      return copy.sort(
        (a, b) => (b.saleQuantityHistory ?? 0) - (a.saleQuantityHistory ?? 0),
      )
    default:
      return copy.sort((a, b) => time(b.createdAt) - time(a.createdAt))
  }
}

const P_SEARCH = 'productSearch'
const P_CATALOG = 'productCatalog'
const P_FILTERS = 'productFilters'
const P_SORT = 'productSort'

export const parseProductListParams = (
  p: URLSearchParams,
): ProductListState => {
  const wanted = new Set(
    (p.get(P_FILTERS) ?? '').split(',').map((x) => x.trim()),
  )
  const sort = p.get(P_SORT)
  return {
    search: p.get(P_SEARCH) ?? '',
    catalog: p.get(P_CATALOG) || null,
    flags: PRODUCT_FLAGS.filter((f) => wanted.has(f)),
    sort: sort === 'az' || sort === 'sold' ? sort : 'new',
  }
}

export const writeProductListParams = (
  p: URLSearchParams,
  s: ProductListState,
): URLSearchParams => {
  const next = new URLSearchParams(p)
  const set = (key: string, value: string | null) => {
    if (value) next.set(key, value)
    else next.delete(key)
  }
  set(P_SEARCH, (s.search ?? '').trim())
  set(P_CATALOG, s.catalog)
  set(P_FILTERS, PRODUCT_FLAGS.filter((f) => s.flags.includes(f)).join(','))
  set(P_SORT, s.sort === 'new' ? null : s.sort)
  return next
}

// Nhớ tham số món của danh sách (tìm / lọc / sắp) trong phiên để trang chi tiết quay lại đúng chỗ.
// sessionStorage có thể bị chặn (chế độ riêng tư, iframe…) → mọi lần đọc / ghi đều bọc try/catch.
const PRODUCT_LIST_QUERY_KEY = 'productListQuery'

export const rememberProductListQuery = (query: string): void => {
  try {
    if (query) sessionStorage.setItem(PRODUCT_LIST_QUERY_KEY, query)
    else sessionStorage.removeItem(PRODUCT_LIST_QUERY_KEY)
  } catch {
    // bỏ qua: không nhớ được thì quay về danh sách mặc định
  }
}

export const getProductListQuery = (): string => {
  try {
    return sessionStorage.getItem(PRODUCT_LIST_QUERY_KEY) ?? ''
  } catch {
    return ''
  }
}

// Đường dẫn về tab "Sản phẩm" kèm tham số món đã nhớ
export const getProductListPath = (): string => {
  const query = getProductListQuery()
  const base = `${ROUTE.STAFF_MENU_AND_PRODUCT_MANAGEMENT}?tab=product`
  return query ? `${base}&${query}` : base
}
