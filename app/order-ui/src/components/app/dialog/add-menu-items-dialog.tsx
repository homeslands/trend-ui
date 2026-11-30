import { KeyboardEvent, ReactNode, useId, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { Check, CheckCheck, Plus, Search, X } from 'lucide-react'

import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  Input,
} from '@/components/ui'
import { ProductImage } from '@/assets/images'
import { publicFileURL, ROUTE } from '@/constants'
import { useAddMenuItems, useCatalogs, useProducts } from '@/hooks'
import { cn } from '@/lib/utils'
import { IProduct } from '@/types'
import { formatCurrency, showToast } from '@/utils'
import { buildAddMenuItemsPayload, normalizeSearch } from '@/utils/menu-detail'

import DiscardChangesDialog from './discard-changes-dialog'

// Số mỗi ngày mặc định khi chọn món có giới hạn
const DEFAULT_STOCK = '20'

interface AddMenuItemsDialogProps {
  branchSlug: string
  menuSlug: string
  onAdded: () => void
  // Món đã có trong thực đơn: ẩn khỏi danh sách (danh sách sản phẩm có thể chưa kịp làm mới)
  existingProductSlugs?: string[]
  trigger?: ReactNode
}

type SelectedItem = { product: IProduct; stock: string }

const isValidStock = (value: string) => {
  const n = Number(value)
  return value !== '' && Number.isInteger(n) && n >= 1
}

const getLowestPrice = (product: IProduct): number | null => {
  const prices = product.variants?.map((v) => v.price) ?? []
  return prices.length ? Math.min(...prices) : null
}

export default function AddMenuItemsDialog({
  branchSlug,
  menuSlug,
  onAdded,
  existingProductSlugs,
  trigger,
}: AddMenuItemsDialogProps) {
  const { t } = useTranslation(['menu'])
  const { t: tCommon } = useTranslation('common')
  const stockErrorId = useId()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [isOpen, setIsOpen] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [catalog, setCatalog] = useState('all')
  // Theo thứ tự bấm chọn
  const [selected, setSelected] = useState<SelectedItem[]>([])
  const [bulkStock, setBulkStock] = useState(DEFAULT_STOCK)

  const {
    data: productsData,
    isLoading,
    isFetching,
    isPlaceholderData,
  } = useProducts(
    {
      branch: branchSlug,
      menu: menuSlug,
      inMenu: false,
      isPossibleCreateMenuItemForBranch: true,
      hasPaging: false,
    },
    isOpen,
  )
  const { data: catalogsData } = useCatalogs()
  const { mutate: addMenuItems, isPending } = useAddMenuItems()

  const products = useMemo(() => {
    const items = productsData?.result?.items ?? []
    if (!existingProductSlugs?.length) return items
    const existing = new Set(existingProductSlugs)
    return items.filter((p) => !existing.has(p.slug))
  }, [productsData, existingProductSlugs])
  // Đang hiện dữ liệu cũ (keepPreviousData) của thực đơn khác → chưa cho chọn
  const isStale = !!isFetching && !!isPlaceholderData

  // Danh mục theo thứ tự danh sách danh mục; danh mục chỉ có trên món (không có trong danh sách) thêm vào cuối
  const catalogChips = useMemo(() => {
    const chips = new Map<string, { slug: string; name: string; count: number }>()
    for (const c of catalogsData?.result ?? []) {
      chips.set(c.slug, { slug: c.slug, name: c.name, count: 0 })
    }
    for (const p of products) {
      const c = p.catalog
      if (!c?.slug) continue
      const chip = chips.get(c.slug) ?? { slug: c.slug, name: c.name, count: 0 }
      chip.count += 1
      chips.set(c.slug, chip)
    }
    return [...chips.values()].filter((c) => c.count > 0)
  }, [catalogsData, products])

  const visibleProducts = useMemo(() => {
    const q = normalizeSearch(search)
    return products.filter(
      (p) =>
        (catalog === 'all' || p.catalog?.slug === catalog) &&
        (!q || normalizeSearch(p.name).includes(q)),
    )
  }, [products, catalog, search])

  const selectedSlugs = useMemo(
    () => new Set(selected.map((s) => s.product.slug)),
    [selected],
  )
  const limitedCount = selected.filter((s) => s.product.isLimit).length
  const hasInvalid = selected.some(
    (s) => s.product.isLimit && !isValidStock(s.stock),
  )
  const isBulkInvalid = limitedCount >= 2 && !isValidStock(bulkStock)
  const showStockError = hasInvalid || isBulkInvalid
  const canSubmit = selected.length > 0 && !hasInvalid && !isPending

  const reset = () => {
    setSelected([])
    setSearch('')
    setCatalog('all')
    setBulkStock(DEFAULT_STOCK)
    setConfirmOpen(false)
  }

  const close = () => {
    reset()
    setIsOpen(false)
  }

  // Mọi cách đóng (Esc, ✕, bấm ra ngoài, "Huỷ") đi qua đây
  const requestClose = () => {
    if (isPending) return
    if (selected.length > 0) {
      setConfirmOpen(true)
      return
    }
    close()
  }

  const handleOpenChange = (open: boolean) => {
    if (open) setIsOpen(true)
    else requestClose()
  }

  const toggle = (product: IProduct) => {
    setSelected((prev) =>
      prev.some((s) => s.product.slug === product.slug)
        ? prev.filter((s) => s.product.slug !== product.slug)
        : [
            ...prev,
            { product, stock: product.isLimit ? DEFAULT_STOCK : '' },
          ],
    )
  }

  // "Chọn tất cả" theo danh sách đang hiện (từ khoá + danh mục); món đã chọn giữ chỗ cũ
  const allVisibleSelected =
    visibleProducts.length > 0 &&
    visibleProducts.every((p) => selectedSlugs.has(p.slug))

  const toggleAllVisible = () => {
    if (isStale) return
    if (allVisibleSelected) {
      const visible = new Set(visibleProducts.map((p) => p.slug))
      setSelected((prev) => prev.filter((s) => !visible.has(s.product.slug)))
      return
    }
    setSelected((prev) => {
      const have = new Set(prev.map((s) => s.product.slug))
      return [
        ...prev,
        ...visibleProducts
          .filter((p) => !have.has(p.slug))
          .map((p) => ({ product: p, stock: p.isLimit ? DEFAULT_STOCK : '' })),
      ]
    })
  }

  const selectRow = (product: IProduct) => {
    if (isStale) return
    toggle(product)
  }

  const handleRowKeyDown = (e: KeyboardEvent, product: IProduct) => {
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault()
      selectRow(product)
    }
  }

  const setStock = (slug: string, value: string) => {
    const digits = value.replace(/\D/g, '')
    setSelected((prev) =>
      prev.map((s) => (s.product.slug === slug ? { ...s, stock: digits } : s)),
    )
  }

  const applyBulk = () => {
    if (!isValidStock(bulkStock)) return
    setSelected((prev) =>
      prev.map((s) => (s.product.isLimit ? { ...s, stock: bulkStock } : s)),
    )
  }

  const openChefArea = () => {
    close()
    navigate(ROUTE.STAFF_CHEF_AREA_MANAGEMENT)
  }

  const handleSubmit = () => {
    if (!canSubmit) return
    const count = selected.length
    const payload = buildAddMenuItemsPayload(
      menuSlug,
      selected.map((s) => ({
        product: s.product,
        stock: s.product.isLimit ? Number(s.stock) : null,
      })),
    )
    // Lỗi → toast toàn cục, giữ lựa chọn
    addMenuItems(payload, {
      onSuccess: () => {
        showToast(t('menu.addItemsDone', { count }))
        queryClient.invalidateQueries({ queryKey: ['products'] })
        close()
        onAdded()
      },
    })
  }

  const chipClass = (active: boolean) =>
    cn(
      'rounded-full border px-3 py-1 text-xs transition-colors max-[759px]:shrink-0 max-[759px]:whitespace-nowrap sm:text-sm',
      active
        ? 'border-foreground bg-foreground text-background'
        : 'bg-background hover:bg-muted',
    )

  return (
    <>
      <Dialog open={isOpen} onOpenChange={handleOpenChange}>
        <DialogTrigger asChild>
          {trigger ?? (
            <Button className="gap-1">
              <Plus className="h-4 w-4" />
              {t('menu.addMenuItem')}
            </Button>
          )}
        </DialogTrigger>
        <DialogContent
          className="flex h-[min(680px,92vh)] w-[calc(100%-2rem)] max-w-5xl flex-col gap-4 rounded-lg p-4 sm:px-6 sm:py-5"
          onEscapeKeyDown={(e) => isPending && e.preventDefault()}
          onPointerDownOutside={(e) => isPending && e.preventDefault()}
          onInteractOutside={(e) => isPending && e.preventDefault()}
        >
          <DialogHeader className="pr-6 text-left">
            <DialogTitle>{t('menu.addItemsTitle')}</DialogTitle>
            {/* Màn hẹp: chỉ để cho trình đọc màn hình, nhường chỗ cho danh sách món */}
            <DialogDescription className="max-[759px]:sr-only">
              {t('menu.addItemsDescription')}
            </DialogDescription>
          </DialogHeader>

          {/* < 760px: xếp dọc, cột "Đã chọn" ở dưới; danh sách món không nhỏ hơn ~3 dòng,
              thiếu chỗ thì cả phần thân cuộn. >= 760px: hai cột, mỗi danh sách tự cuộn */}
          <div className="flex min-h-0 flex-1 flex-col gap-4 max-[759px]:overflow-y-auto min-[760px]:grid min-[760px]:grid-cols-[minmax(0,1fr)_320px] min-[760px]:grid-rows-1">
            {/* Cột chọn món */}
            <div className="flex min-h-0 flex-col gap-2.5 max-[759px]:flex-[1_0_auto]">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={t('menu.addItemsSearch')}
                  aria-label={t('menu.addItemsSearch')}
                  className="pl-9"
                />
              </div>

              <div className="scrollbar-hide flex flex-wrap gap-1.5 max-[759px]:flex-nowrap max-[759px]:overflow-x-auto max-[759px]:py-0.5">
                <button
                  type="button"
                  aria-pressed={catalog === 'all'}
                  className={chipClass(catalog === 'all')}
                  onClick={() => setCatalog('all')}
                >
                  {t('menu.detailFilterAll')}
                  <span className="ml-1 tabular-nums opacity-70">
                    {products.length}
                  </span>
                </button>
                {catalogChips.map((c) => (
                  <button
                    key={c.slug}
                    type="button"
                    aria-pressed={catalog === c.slug}
                    className={chipClass(catalog === c.slug)}
                    onClick={() => setCatalog(c.slug)}
                  >
                    {c.name}
                    <span className="ml-1 tabular-nums opacity-70">{c.count}</span>
                  </button>
                ))}
              </div>

              {visibleProducts.length > 0 && (
                <div className="flex justify-end">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-8 gap-1.5"
                    disabled={isStale}
                    onClick={toggleAllVisible}
                  >
                    {allVisibleSelected ? (
                      <X className="h-3.5 w-3.5" />
                    ) : (
                      <CheckCheck className="h-3.5 w-3.5" />
                    )}
                    {allVisibleSelected
                      ? t('menu.addItemsDeselectAll', { count: visibleProducts.length })
                      : t('menu.addItemsSelectAll', { count: visibleProducts.length })}
                  </Button>
                </div>
              )}

              <div
                role="listbox"
                aria-multiselectable="true"
                aria-label={t('menu.addItemsTitle')}
                aria-busy={isLoading || isStale}
                className="min-h-0 flex-1 overflow-y-auto rounded-lg border max-[759px]:flex-[1_0_11rem]"
              >
                {visibleProducts.length > 0 ? (
                  visibleProducts.map((product) => {
                    const checked = selectedSlugs.has(product.slug)
                    const price = getLowestPrice(product)
                    return (
                      <div
                        key={product.slug}
                        role="option"
                        tabIndex={0}
                        aria-selected={checked}
                        aria-checked={checked}
                        aria-disabled={isStale || undefined}
                        onClick={() => selectRow(product)}
                        onKeyDown={(e) => handleRowKeyDown(e, product)}
                        className={cn(
                          'grid cursor-pointer aria-disabled:cursor-wait aria-disabled:opacity-60 grid-cols-[18px_40px_minmax(0,1fr)_auto] items-center gap-2.5 border-t px-3 py-2 first:border-t-0 hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary',
                          checked && 'bg-primary/10 hover:bg-primary/10',
                        )}
                      >
                        <span
                          aria-hidden="true"
                          className={cn(
                            'grid h-[18px] w-[18px] place-items-center rounded border-[1.5px]',
                            checked
                              ? 'border-primary bg-primary text-primary-foreground'
                              : 'border-input',
                          )}
                        >
                          {checked && <Check className="h-3 w-3" />}
                        </span>
                        <img
                          src={
                            product.image
                              ? `${publicFileURL}/${product.image}`
                              : ProductImage
                          }
                          alt=""
                          className="h-10 w-10 rounded-md object-cover"
                        />
                        <span className="flex min-w-0 flex-col">
                          <span className="text-sm font-medium [overflow-wrap:anywhere]">
                            {product.name}
                            {product.isLimit && (
                              <span className="ml-1.5 inline-block rounded bg-amber-100 px-1.5 align-middle text-[11px] font-semibold text-amber-700 dark:bg-amber-500/15 dark:text-amber-400">
                                {t('menu.addItemsLimitBadge')}
                              </span>
                            )}
                          </span>
                          {product.catalog?.name && (
                            <span className="text-xs text-muted-foreground">
                              {product.catalog.name}
                            </span>
                          )}
                        </span>
                        <span className="whitespace-nowrap text-sm tabular-nums text-muted-foreground">
                          {price != null ? formatCurrency(price) : ''}
                        </span>
                      </div>
                    )
                  })
                ) : (
                  <p
                    role={isLoading ? 'status' : undefined}
                    className="px-2 py-4 text-center text-sm text-muted-foreground"
                  >
                    {isLoading
                      ? tCommon('common.loading')
                      : t('menu.addItemsNoProducts')}
                  </p>
                )}
              </div>

              <p className="text-xs text-muted-foreground">
                {t('menu.addItemsMissing')}{' '}
                <button
                  type="button"
                  className="font-medium text-primary hover:underline"
                  onClick={openChefArea}
                >
                  {t('menu.addItemsOpenChefArea')}
                </button>
              </p>
            </div>

            {/* Cột đã chọn */}
            <div
              data-testid="add-items-selected"
              className="flex min-h-0 flex-col rounded-lg border bg-muted/50 max-[759px]:shrink-0"
            >
              <div className="flex items-center justify-between gap-2 border-b px-3 py-2.5">
                <h3 className="text-sm font-semibold">
                  {t('menu.addItemsSelected', { count: selected.length })}
                </h3>
                {selected.length > 0 && (
                  <button
                    type="button"
                    className="text-xs font-medium text-primary hover:underline"
                    onClick={() => setSelected([])}
                  >
                    {t('menu.addItemsClear')}
                  </button>
                )}
              </div>

              <div className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto p-2 max-[759px]:max-h-[30vh] max-[759px]:flex-initial">
                {selected.length > 0 ? (
                  selected.map(({ product, stock }) => {
                    const invalid = product.isLimit && !isValidStock(stock)
                    return (
                      <div
                        key={product.slug}
                        className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-2 rounded-md border bg-background px-2.5 py-2"
                      >
                        <span className="text-sm font-medium [overflow-wrap:anywhere]">
                          {product.name}
                        </span>
                        {product.isLimit ? (
                          <Input
                            inputMode="numeric"
                            value={stock}
                            onChange={(e) => setStock(product.slug, e.target.value)}
                            aria-label={t('menu.addItemsStockAria', {
                              name: product.name,
                            })}
                            aria-invalid={invalid}
                            aria-describedby={invalid ? stockErrorId : undefined}
                            className={cn(
                              'h-8 w-[72px] px-1.5 text-right tabular-nums',
                              invalid &&
                                'border-destructive focus-visible:ring-destructive',
                            )}
                          />
                        ) : (
                          <span className="text-xs text-muted-foreground">
                            {t('menu.detailUnlimited')}
                          </span>
                        )}
                        <button
                          type="button"
                          aria-label={t('menu.addItemsRemoveAria', {
                            name: product.name,
                          })}
                          className="grid h-6 w-6 place-items-center rounded text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                          onClick={() => toggle(product)}
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )
                  })
                ) : (
                  <p className="px-2 py-4 text-center text-sm text-muted-foreground">
                    {t('menu.addItemsNoneSelected')}
                  </p>
                )}
              </div>

              {limitedCount >= 2 && (
                <div className="flex flex-wrap items-center gap-1.5 border-t px-3 py-2 text-xs text-muted-foreground">
                  <span>{t('menu.addItemsBulk', { count: limitedCount })}</span>
                  <Input
                    inputMode="numeric"
                    value={bulkStock}
                    onChange={(e) => setBulkStock(e.target.value.replace(/\D/g, ''))}
                    aria-label={t('menu.addItemsBulk', { count: limitedCount })}
                    aria-invalid={isBulkInvalid}
                    aria-describedby={isBulkInvalid ? stockErrorId : undefined}
                    className={cn(
                      'h-7 w-16 px-1.5 text-right text-xs tabular-nums',
                      isBulkInvalid &&
                        'border-destructive focus-visible:ring-destructive',
                    )}
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-7 px-2.5 text-xs"
                    disabled={isBulkInvalid}
                    onClick={applyBulk}
                  >
                    {t('menu.addItemsBulkApply')}
                  </Button>
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2.5 border-t pt-3.5">
            {/* Màn hẹp: tóm tắt một hàng riêng phía trên hai nút */}
            <span
              className={`min-w-0 flex-1 text-sm text-muted-foreground ${selected.length > 0 ? 'max-[759px]:basis-full' : ''}`}
            >
              {selected.length > 0 &&
                t('menu.addItemsSummary', {
                  count: selected.length,
                  limited: limitedCount,
                })}
              {showStockError && (
                <>
                  <span aria-hidden="true">{' · '}</span>
                  <span id={stockErrorId} className="text-destructive">
                    {t('menu.stockEditInvalid')}
                  </span>
                </>
              )}
            </span>
            <Button
              type="button"
              variant="ghost"
              disabled={isPending}
              onClick={requestClose}
            >
              {t('menu.stockEditCancel')}
            </Button>
            <Button type="button" disabled={!canSubmit} onClick={handleSubmit}>
              {selected.length > 0
                ? t('menu.addItemsSubmit', { count: selected.length })
                : t('menu.addItemsSubmitEmpty')}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <DiscardChangesDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title={t('menu.addItemsDiscardTitle')}
        description={t('menu.addItemsDiscardDescription')}
        continueLabel={t('menu.addItemsDiscardContinue')}
        discardLabel={t('menu.addItemsDiscardConfirm')}
        onDiscard={close}
      />
    </>
  )
}
