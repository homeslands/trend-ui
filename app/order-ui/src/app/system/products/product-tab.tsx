import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Loader2 } from 'lucide-react'

import { Button, Skeleton } from '@/components/ui'
import { CreateProductDialog } from '@/components/app/dialog'
import { useProducts } from '@/hooks'
import { cn } from '@/lib/utils'
import { useUserStore } from '@/stores'
import type { IProduct } from '@/types'
import {
  filterProducts,
  getCatalogOptions,
  getFlagCounts,
  parseProductListParams,
  rememberProductListQuery,
  sortProducts,
  writeProductListParams,
  type ProductFlag,
  type ProductListState,
} from '@/utils'
import { canCreateProduct } from '@/utils/create-product-wizard'
import { PRODUCT_LIST_GRID, ProductListRow } from './components/product-list-row'
import { ProductListActions, ProductListSearchBar } from './components/product-list-toolbar'
import { ProductListFilters } from './components/product-list-filters'

const PAGE_SIZE = 30
const SKELETON_ROWS = 6
const NO_PRODUCTS: IProduct[] = []

// Dạng chuẩn của riêng các tham số món trên URL (bỏ qua tab, subTab, …)
const productParamsKey = (sp: URLSearchParams) =>
  writeProductListParams(new URLSearchParams(), parseProductListParams(sp)).toString()

// Đang gõ trong ô nhập / đang mở dialog → "/" không chiếm phím
const isTypingTarget = (target: EventTarget | null) => {
  const el = target as HTMLElement | null
  if (!el || typeof el.closest !== 'function') return false
  return (
    el.isContentEditable ||
    !!el.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])')
  )
}

/**
 * Tab "Quản lý món": tải hết món một lần (BE không tìm theo tên), rồi tìm / lọc / đếm / sắp
 * trên trình duyệt. Trạng thái nằm trên URL (productSearch, productCatalog, productFilters, productSort).
 * `toolbarStart`: phần bên trái thanh trên (nhóm nút subTab khi dùng trong trang Thực đơn & món).
 */
export default function ProductTab({ toolbarStart }: { toolbarStart?: ReactNode }) {
  const { t } = useTranslation(['product'])
  const [searchParams, setSearchParams] = useSearchParams()
  const [state, setState] = useState<ProductListState>(() =>
    parseProductListParams(searchParams),
  )
  const [limit, setLimit] = useState(PAGE_SIZE)
  const [createOpen, setCreateOpen] = useState(false)
  // URL ↔ state: các lần ghi của chính trang đang chờ URL cập nhật (theo thứ tự),
  // và khoá URL đã áp vào state lần gần nhất.
  const pendingWritesRef = useRef<string[]>([])
  const appliedKeyRef = useRef(productParamsKey(searchParams))
  const searchRef = useRef<HTMLInputElement>(null)
  const { userInfo } = useUserStore()
  const canCreate = canCreateProduct(userInfo?.role?.name)

  const { data, isPending, isError, isFetching, refetch } = useProducts(
    { hasPaging: false },
    true,
  )
  const products = data?.result?.items ?? NO_PRODUCTS
  const hasData = !!data?.result

  const update = (patch: Partial<ProductListState>) => {
    const next = { ...state, ...patch }
    setState(next)
    setLimit(PAGE_SIZE)
    const key = productParamsKey(writeProductListParams(searchParams, next))
    const pending = pendingWritesRef.current
    // URL đã đúng (vd. chỉ thêm dấu cách cuối từ khoá) → không ghi
    if (key === (pending.length ? pending[pending.length - 1] : appliedKeyRef.current)) return
    pending.push(key)
    setSearchParams((prev) => writeProductListParams(prev, next), { replace: true })
  }

  // URL đổi từ bên ngoài (Back / Forward, link xoá tham số) → đọc lại trạng thái
  useEffect(() => {
    const key = productParamsKey(searchParams)
    const pending = pendingWritesRef.current
    const i = pending.indexOf(key)
    if (i !== -1) {
      // lần ghi của chính mình đã tới URL
      pendingWritesRef.current = pending.slice(i + 1)
      appliedKeyRef.current = key
      return
    }
    if (key === appliedKeyRef.current) return // chỉ tham số khác (tab, subTab…) đổi
    pendingWritesRef.current = []
    appliedKeyRef.current = key
    setState(parseProductListParams(searchParams))
    setLimit(PAGE_SIZE)
  }, [searchParams])

  // Nhớ tham số món trên URL để breadcrumb / nút quay lại ở trang chi tiết về đúng danh sách
  const productQuery = productParamsKey(searchParams)
  useEffect(() => {
    rememberProductListQuery(productQuery)
  }, [productQuery])

  const clearFilters = () => update({ search: '', catalog: null, flags: [] })
  const toggleFlag = (f: ProductFlag) =>
    update({
      flags: state.flags.includes(f) ? state.flags.filter((x) => x !== f) : [...state.flags, f],
    })

  // Phím "/" → vào ô tìm
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return
      if (isTypingTarget(e.target)) return
      if (document.querySelector('[role="dialog"], [role="alertdialog"], [role="menu"]')) return
      e.preventDefault()
      searchRef.current?.focus()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [])

  const matched = useMemo(() => filterProducts(products, state), [products, state])

  // Dòng "dính": món đang hiện (đã dựng) mà sau khi tải lại không còn khớp (vd. vừa thêm giá
  // dưới "Chưa có giá") hoặc bị sắp ra sau mốc 30 (vd. đổi tên dưới "Tên A → Z") vẫn được dựng,
  // để dialog đang mở trong dòng đó không bị gỡ. Chỉ làm mới khi từ khoá / danh mục / nhãn /
  // cách sắp đổi.
  const stateKey = JSON.stringify([state.search, state.catalog, state.flags, state.sort])
  const stickyRef = useRef<{ key: string; slugs: Set<string> }>({ key: '', slugs: new Set() })
  const sticky = stickyRef.current.key === stateKey ? stickyRef.current.slugs : null
  const rows = useMemo(() => {
    let list = matched
    if (sticky?.size) {
      const inMatched = new Set(matched.map((p) => p.slug))
      const kept = products.filter((p) => sticky.has(p.slug) && !inMatched.has(p.slug))
      if (kept.length) list = [...matched, ...kept]
    }
    return sortProducts(list, state.sort)
  }, [matched, products, state.sort, sticky])
  const visibleRows = useMemo(
    () => rows.filter((p, i) => i < limit || !!sticky?.has(p.slug)),
    [rows, limit, sticky],
  )
  useEffect(() => {
    stickyRef.current = { key: stateKey, slugs: new Set(visibleRows.map((p) => p.slug)) }
  }, [visibleRows, stateKey])

  const catalogs = useMemo(() => getCatalogOptions(products, state), [products, state])
  const catalogAllCount = useMemo(
    () => filterProducts(products, state, { catalog: true }).length,
    [products, state],
  )
  const flagCounts = useMemo(() => getFlagCounts(products, state), [products, state])

  const isFiltered = !!state.search.trim() || !!state.catalog || state.flags.length > 0
  const remaining = rows.length - visibleRows.length

  const createButton = canCreate && (
    <Button type="button" onClick={() => setCreateOpen(true)}>
      {t('product.listCreate')}
    </Button>
  )

  const renderBody = () => {
    if (!hasData && isPending && !isError) {
      return (
        <div aria-busy="true">
          {Array.from({ length: SKELETON_ROWS }, (_, i) => (
            <div
              key={i}
              data-testid="product-list-skeleton"
              className="flex items-center gap-3.5 border-b px-3.5 py-2.5 last:border-b-0"
            >
              <Skeleton className="h-[52px] w-[52px] flex-none rounded-lg" />
              <div className="flex flex-1 flex-col gap-2">
                <Skeleton className="h-4 w-2/5" />
                <Skeleton className="h-3 w-3/5" />
              </div>
            </div>
          ))}
        </div>
      )
    }
    if (!hasData && isError) {
      return (
        <div role="alert" className="flex flex-col items-center gap-2.5 px-4 py-10 text-center">
          <p className="text-sm text-destructive">{t('product.listLoadError')}</p>
          <Button
            type="button"
            variant="outline"
            disabled={isFetching}
            aria-busy={isFetching}
            onClick={() => refetch()}
            className="gap-1.5"
          >
            {isFetching && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
            {t('product.listRetry')}
          </Button>
        </div>
      )
    }
    if (rows.length === 0) {
      const none = products.length === 0 && !isFiltered
      const query = state.search.trim()
      return (
        <div className="flex flex-col items-center gap-2.5 px-4 py-10 text-center">
          <strong className="break-words">
            {none
              ? t('product.listEmptyNone')
              : query
                ? t('product.listEmptyQuery', { query })
                : t('product.listEmptyFiltered')}
          </strong>
          {!none && (
            <p className="text-sm text-muted-foreground">
              {state.catalog || state.flags.length
                ? t('product.listEmptyHintFilters')
                : t('product.listEmptyHintSpelling')}
            </p>
          )}
          <div className="flex flex-wrap justify-center gap-2">
            {!none && (
              <Button type="button" variant="outline" onClick={clearFilters}>
                {t('product.listClearFilters')}
              </Button>
            )}
            {createButton}
          </div>
        </div>
      )
    }
    return (
      <>
        <div
          className={cn(
            'hidden items-center gap-x-3.5 border-b bg-muted px-3.5 py-2 text-xs text-muted-foreground md:grid',
            PRODUCT_LIST_GRID,
          )}
        >
          <span />
          <span>{t('product.listColName')}</span>
          <span>{t('product.listColCatalog')}</span>
          <span>{t('product.listColPrice')}</span>
          <span>{t('product.listColTags')}</span>
          <span />
        </div>
        {visibleRows.map((product) => (
          <ProductListRow key={product.slug} product={product} search={state.search} />
        ))}
        {remaining > 0 && (
          <div className="flex justify-center border-t p-3">
            <Button type="button" variant="outline" onClick={() => setLimit((l) => l + PAGE_SIZE)}>
              {t('product.listShowMore', {
                count: Math.min(PAGE_SIZE, remaining),
                remaining,
              })}
            </Button>
          </div>
        )}
      </>
    )
  }

  return (
    // grid-cols-1 (minmax(0,1fr)) + min-w-0: hàng chip cuộn ngang bên trong, không nới rộng trang
    <div className="grid w-full min-w-0 grid-cols-1 gap-3">
      {/* Dính đầu vùng cuộn của SystemLayout: thanh trên + tìm / sắp + chip danh mục / nhãn.
          Âm lề = đệm của <main> (px-2 dưới md, px-4 từ md — cùng mốc 768px với useIsMobile)
          để khối phủ kín ngang; z-20 dưới popover / dialog (z-50). */}
      <div className="sticky top-0 z-20 -mx-2 grid min-w-0 grid-cols-1 gap-3 bg-background px-2 pb-2 pt-1 shadow-[0_10px_10px_-10px_rgba(0,0,0,0.15)] md:-mx-4 md:px-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          {toolbarStart}
          <ProductListActions onCreate={() => setCreateOpen(true)} />
        </div>

        <ProductListSearchBar
          inputRef={searchRef}
          search={state.search}
          sort={state.sort}
          onSearchChange={(search) => update({ search })}
          onSortChange={(sort) => update({ sort })}
        />

        {hasData && (
          <ProductListFilters
            catalogs={catalogs}
            catalogAllCount={catalogAllCount}
            selectedCatalog={state.catalog}
            onCatalogChange={(catalog) => update({ catalog })}
            flagCounts={flagCounts}
            selectedFlags={state.flags}
            onFlagToggle={toggleFlag}
          />
        )}
      </div>

      {hasData && (
        <div className="flex flex-wrap justify-between gap-2.5 text-[13px] text-muted-foreground">
          <span aria-live="polite">
            {isFiltered
              ? t('product.listResultMatched', {
                  count: products.length,
                  shown: matched.length,
                  total: products.length,
                })
              : t('product.listResultCount', { count: products.length })}
          </span>
          {isFiltered && (
            <button
              type="button"
              onClick={clearFilters}
              className="rounded-sm font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              {t('product.listClearFilters')}
            </button>
          )}
        </div>
      )}

      <div className="overflow-hidden rounded-xl border bg-background">{renderBody()}</div>

      {canCreate && <CreateProductDialog isOpen={createOpen} onOpenChange={setCreateOpen} />}
    </div>
  )
}
