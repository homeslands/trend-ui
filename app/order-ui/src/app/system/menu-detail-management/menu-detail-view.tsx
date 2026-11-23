import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useMutationState, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { Helmet } from 'react-helmet'
import { ListChecks, Loader2, Lock, LockOpen, Search } from 'lucide-react'
import moment from 'moment'
import { isAxiosError } from 'axios'

import {
  MENU_ITEM_MUTATION_KEY,
  useBulkLockMenuItems,
  useCatalogs,
  useHasAuthority,
  useMenuSyncTargets,
  useSpecificMenu,
} from '@/hooks'
import {
  BULK_DELETE_MENU_ITEM_AUTHORITY,
  BULK_LOCK_MENU_ITEM_AUTHORITY,
} from '@/constants/sidebar-permission'
import { MenuDetailSkeleton } from '@/app/system/menu-detail-management/components/menu-detail-skeleton'
import { MenuItemRow, MenuRelationLine, MenuSyncBanner } from './components'
import {
  AddMenuItemsDialog,
  ApplyMenuItemsDialog,
  BulkDeleteMenuItemsDialog,
  IBulkDeleteMenuItemsResult,
} from '@/components/app/dialog'
import { Button, Checkbox, Input } from '@/components/ui'
import { cn } from '@/lib/utils'
import {
  DELETED_PRODUCT_GROUP_KEY,
  MenuDetailFilter,
  canUseMenuSync,
  countMenuItems,
  filterMenuItems,
  getMenuDayIndex,
  getMenuSessionChanges,
  groupMenuItemsByCatalog,
  hasProduct,
  isMenuNotFoundError,
  runBulkMenuItemsInChunks,
  showErrorToast,
  showToast,
  splitLockableMenuItems,
} from '@/utils'
import { IApiErrorResponse, IMenuItem, ISpecificMenuRequest } from '@/types'
import { useUserStore } from '@/stores'

interface MenuDetailViewProps {
  query: ISpecificMenuRequest
  variant: 'manage' | 'today'
}

const FILTERS: { key: MenuDetailFilter; label: string }[] = [
  { key: 'all', label: 'menu.detailFilterAll' },
  { key: 'low', label: 'menu.detailFilterLow' },
  { key: 'limited', label: 'menu.detailFilterLimited' },
  { key: 'locked', label: 'menu.detailFilterLocked' },
]

// cùng lưới với MenuItemRow (chế độ chọn thêm cột ô tick đầu)
const ROW_GRID = 'grid-cols-[48px_minmax(0,1fr)_210px_116px_36px]'
const SELECT_ROW_GRID = 'grid-cols-[20px_48px_minmax(0,1fr)_210px_116px_36px]'

// Checkbox dùng chung chỉ có dấu ✓: trạng thái "một phần" vẽ gạch ngang thay ✓;
// after: nới vùng bấm cho điện thoại
const GROUP_CHECKBOX_CLASS = cn(
  'relative h-5 w-5',
  "after:absolute after:-inset-2.5 after:content-['']",
  'data-[state=indeterminate]:bg-primary data-[state=indeterminate]:text-primary-foreground',
  '[&[data-state=indeterminate]_svg]:hidden',
  "before:absolute before:left-1/2 before:top-1/2 before:hidden before:h-0.5 before:w-2.5 before:-translate-x-1/2 before:-translate-y-1/2 before:rounded-full before:bg-current before:content-['']",
  'data-[state=indeterminate]:before:block',
)

export function MenuDetailView({ query, variant }: MenuDetailViewProps) {
  const { t } = useTranslation(['menu'])
  const { t: tHelmet } = useTranslation('helmet')
  const queryClient = useQueryClient()
  const { data: catalogs } = useCatalogs()
  const { userInfo } = useUserStore()
  const isToday = variant === 'today'
  // tải đủ món một lần để tìm / lọc / đếm đúng
  const {
    data: menuDetail,
    isLoading,
    isFetching,
    error,
  } = useSpecificMenu(
    { ...query, hasPaging: false },
    !!userInfo?.slug,
    isToday
      ? {
          // Hôm nay chưa có menu là trạng thái bình thường (BE trả 117002):
          // không toast toàn cục, không retry
          meta: { ignoreGlobalError: true },
          retry: (failureCount, err) =>
            !isMenuNotFoundError(err) && failureCount < 3,
        }
      : undefined,
  )

  useEffect(() => {
    if (!isToday || !error || isMenuNotFoundError(error)) return
    if (isAxiosError<IApiErrorResponse>(error) && error.response?.data) {
      showErrorToast(
        error.response.data.statusCode,
        error.response.data.message,
      )
    }
  }, [isToday, error])

  const menuDetailData = menuDetail?.result?.items?.[0]

  const canSync = canUseMenuSync(userInfo?.role?.name)
  const { differentCount } = useMenuSyncTargets(
    canSync ? menuDetailData?.slug : undefined,
  )
  const [isApplyOpen, setIsApplyOpen] = useState(false)
  // Thời điểm áp dụng xong: thanh nhắc chỉ hiện với lần sửa gửi sau đó. So theo thời gian
  // (không dùng cờ ẩn + effect) vì chính dialog áp dụng cũng chạy mutation cùng khoá và
  // thông báo của chúng tới useMutationState sau onApplied
  const [bannerHiddenAt, setBannerHiddenAt] = useState(0)
  const mountedAtRef = useRef(Date.now())
  const latestEditedAt = useMutationState({
    filters: { mutationKey: MENU_ITEM_MUTATION_KEY, status: 'success' },
    select: (m) => m.state.submittedAt,
  })
    .filter((at) => at > mountedAtRef.current)
    .reduce((max, at) => Math.max(max, at), 0)
  // giữ giá trị lớn nhất đã thấy: mutation bị gc sau gcTime thì thanh nhắc không tự ẩn
  const [lastEditedAt, setLastEditedAt] = useState(0)
  if (latestEditedAt > lastEditedAt) {
    setLastEditedAt(latestEditedAt)
  }
  // có sửa trong lần vào trang này, và sửa sau lần áp dụng gần nhất
  const showSyncBanner = lastEditedAt > bannerHiddenAt

  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState<MenuDetailFilter>('all')

  const allItems = useMemo(
    () => menuDetailData?.menuItems ?? [],
    [menuDetailData],
  )
  const counts = useMemo(() => countMenuItems(allItems), [allItems])

  // Ảnh chụp danh sách món lần đầu tải mỗi thực đơn (mỗi lần vào trang là một "lần sửa");
  // chờ tải lại xong để không chụp dữ liệu cũ trong cache
  const [snapshots, setSnapshots] = useState<Record<string, IMenuItem[]>>({})
  if (menuDetailData && !isFetching && !(menuDetailData.slug in snapshots)) {
    setSnapshots((prev) => ({
      ...prev,
      [menuDetailData.slug]: menuDetailData.menuItems ?? [],
    }))
  }
  const snapshot = menuDetailData ? snapshots[menuDetailData.slug] : undefined
  const sessionChanges = useMemo(
    () => (snapshot ? getMenuSessionChanges(snapshot, allItems) : []),
    [snapshot, allItems],
  )
  // danh sách sản phẩm của dialog thêm món có thể chưa kịp làm mới → lọc món đã có
  const existingProductSlugs = useMemo(
    () =>
      allItems
        .map((i) => i.product?.slug)
        .filter((slug): slug is string => !!slug),
    [allItems],
  )
  const catalogList = catalogs?.result
  // Danh mục chưa tải xong → một danh sách chưa chia nhóm (không dồn hết vào "Khác")
  const isGrouped = !!catalogList
  const groups = useMemo(() => {
    const visible = filterMenuItems(allItems, filter, search)
    if (!catalogList) {
      // sản phẩm đã xoá vẫn đứng cuối như khi đã chia nhóm
      const ordered = [
        ...visible.filter(hasProduct),
        ...visible.filter((i) => !hasProduct(i)),
      ]
      return ordered.length > 0
        ? [{ key: 'all', name: null, items: ordered }]
        : []
    }
    return groupMenuItemsByCatalog(visible, catalogList)
  }, [allItems, filter, search, catalogList])

  // Chế độ chọn nhiều để xoá: lựa chọn là slug món, giữ khi đổi tìm / lọc
  const [isSelecting, setIsSelecting] = useState(false)
  const [selected, setSelected] = useState<Set<string>>(() => new Set())
  const [isBulkDeleteOpen, setIsBulkDeleteOpen] = useState(false)
  // khoá (true) / mở bán (false) nhiều món đang chạy; null = không chạy
  const [lockingAs, setLockingAs] = useState<boolean | null>(null)
  const isLockRunning = lockingAs !== null
  // Quyền con của nhóm Quản lý thực đơn: không có quyền nào → không có chế độ "Chọn nhiều"
  const canBulkLock = useHasAuthority(BULK_LOCK_MENU_ITEM_AUTHORITY)
  const canBulkDelete = useHasAuthority(BULK_DELETE_MENU_ITEM_AUTHORITY)
  const canBulkSelect = canBulkLock || canBulkDelete
  const { mutateAsync: bulkLock } = useBulkLockMenuItems()
  const selectToggleRef = useRef<HTMLButtonElement>(null)

  // sang thực đơn khác trên cùng route → bỏ chế độ chọn (lựa chọn thuộc thực đơn cũ)
  const currentMenuSlug = menuDetailData?.slug
  const [selectionMenuSlug, setSelectionMenuSlug] = useState(currentMenuSlug)
  if (currentMenuSlug !== selectionMenuSlug) {
    setSelectionMenuSlug(currentMenuSlug)
    setIsSelecting(false)
    setSelected(new Set())
  }

  // món không còn trong thực đơn (sau làm mới) tự bỏ khỏi lựa chọn
  useEffect(() => {
    setSelected((prev) => {
      if (prev.size === 0) return prev
      const present = new Set(allItems.map((i) => i.slug))
      const next = new Set([...prev].filter((slug) => present.has(slug)))
      return next.size === prev.size ? prev : next
    })
  }, [allItems])

  // theo thứ tự hiển thị (nhóm danh mục) để dialog liệt kê tên đúng thứ tự
  const selectedItems = useMemo(() => {
    const ordered = catalogList
      ? groupMenuItemsByCatalog(allItems, catalogList).flatMap((g) => g.items)
      : allItems
    return ordered.filter((i) => selected.has(i.slug))
  }, [allItems, catalogList, selected])
  const selectedCount = selectedItems.length
  const visibleItems = useMemo(() => groups.flatMap((g) => g.items), [groups])
  const unselectedVisibleCount = visibleItems.filter(
    (i) => !selected.has(i.slug),
  ).length

  const setItemsSelected = useCallback((slugs: string[], value: boolean) => {
    setSelected((prev) => {
      const next = new Set(prev)
      for (const slug of slugs) {
        if (value) next.add(slug)
        else next.delete(slug)
      }
      return next
    })
  }, [])

  // Xong / Esc / xoá xong: nút bấm vừa dùng biến mất cùng thanh → đưa focus về nút "Chọn nhiều"
  const exitSelection = useCallback(() => {
    setIsSelecting(false)
    setSelected(new Set())
    selectToggleRef.current?.focus()
  }, [])

  // Esc thoát chế độ chọn khi không có dialog / popover nào đang mở (chúng tự xử lý Esc)
  useEffect(() => {
    if (!isSelecting) return
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || isBulkDeleteOpen || isLockRunning)
        return
      if (document.querySelector('[role="dialog"], [role="alertdialog"]'))
        return
      // đang gõ (ô tìm, ô nhập, vùng soạn thảo): Esc thuộc về ô đó
      if (
        e.target instanceof Element &&
        e.target.closest(
          'input, textarea, select, [contenteditable]:not([contenteditable="false"])',
        )
      )
        return
      exitSelection()
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [isSelecting, isBulkDeleteOpen, isLockRunning, exitSelection])

  // xoá xong hết → thoát; có lỗi → giữ chế độ chọn với đúng các món lỗi
  const handleBulkDeleteFinished = ({
    deleted,
    failed,
  }: IBulkDeleteMenuItemsResult) => {
    if (deleted.length > 0) handleChanged()
    if (failed.length === 0) {
      exitSelection()
      return
    }
    setSelected(new Set(failed))
  }

  // làm mới chi tiết (và nguồn của thanh nhắc đồng bộ) sau thêm / sửa / xoá.
  // ['menus'] (danh sách thực đơn của chi nhánh, có món) nuôi dòng "So với mẫu", dialog áp dụng
  // và xem theo tuần → phải làm mới cùng, nếu không các chỗ đó còn món cũ (như dialog áp dụng).
  const handleChanged = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: ['specific-menu'] })
    queryClient.invalidateQueries({ queryKey: ['specific-menu-infinite'] })
    queryClient.invalidateQueries({ queryKey: ['menus'] })
  }, [queryClient])

  // Khoá / mở bán nhiều món: một request PATCH /menu-item/bulk/lock (≤ 200 món mỗi lô, BE đổi hết
  // hoặc không đổi món nào). Không hỏi xác nhận (đảo lại được). Xong → thoát chế độ chọn;
  // lỗi → toast lỗi chung, giữ lựa chọn để thử lại (quá 200 món mà lô sau lỗi: chỉ chọn lại phần còn lại).
  const { toLock, toUnlock } = useMemo(
    () => splitLockableMenuItems(selectedItems),
    [selectedItems],
  )

  const runBulkLock = async (isLocked: boolean) => {
    const menuSlug = menuDetailData?.slug
    const targets = (isLocked ? toLock : toUnlock).map((item) => item.slug)
    if (!menuSlug || targets.length === 0 || isLockRunning) return
    setLockingAs(isLocked)
    const { done, remaining, error } = await runBulkMenuItemsInChunks(
      targets,
      (chunk) => bulkLock({ menuSlug, menuItemSlugs: chunk, isLocked }),
    )
    setLockingAs(null)
    // cả khi lỗi: tải lại (vd. 113010 — có món vừa bị xoá ở nơi khác → tự bỏ khỏi lựa chọn)
    handleChanged()
    if (!error) {
      showToast(
        t(isLocked ? 'menu.bulkLockDone' : 'menu.bulkUnlockDone', {
          count: done.length,
        }),
      )
      exitSelection()
      return
    }
    if (done.length > 0) {
      showToast(
        t(isLocked ? 'menu.bulkLockPartial' : 'menu.bulkUnlockPartial', {
          done: done.length,
          total: targets.length,
          failed: remaining.length,
        }),
      )
      setSelected(new Set(remaining))
    }
  }

  const weekday = (dayIndex: number) =>
    t(`dayOfWeek.${dayIndex}`, { ns: 'common' })

  const sourceLabel = menuDetailData
    ? menuDetailData.isTemplate
      ? weekday(getMenuDayIndex(menuDetailData))
      : moment(menuDetailData.date).format('DD/MM/YYYY')
    : ''

  const title = isToday
    ? `${t('menu.todayMenuTitle')} - ${moment(menuDetailData?.date ?? query.date).format('DD/MM/YYYY')}`
    : !menuDetailData
      ? t('menu.title')
      : menuDetailData.isTemplate
        ? t('menu.detailTitleTemplate', {
            day: weekday(getMenuDayIndex(menuDetailData)),
          })
        : t('menu.detailTitleDated', {
            // tiêu đề phải khớp ngày hiển thị nên lấy thứ theo ngày
            day: weekday(moment(menuDetailData.date).isoWeekday() - 1),
            date: moment(menuDetailData.date).format('DD/MM/YYYY'),
          })

  const chipClass = (active: boolean) =>
    cn(
      'rounded-full border px-3 py-1 text-xs transition-colors sm:text-sm',
      active
        ? 'border-foreground bg-foreground text-background'
        : 'bg-background hover:bg-muted',
    )

  if (isLoading) {
    return <MenuDetailSkeleton />
  }

  const hasVisibleItems = groups.length > 0

  return (
    <div className="flex flex-col gap-3.5" data-variant={variant}>
      <Helmet>
        <meta charSet="utf-8" />
        <title>{tHelmet('helmet.menu.manageMenu')}</title>
        <meta name="description" content={tHelmet('helmet.menu.title')} />
      </Helmet>

      {/* Giữ phần đầu + thanh tìm / lọc khi cuộn (màn rộng). Điện thoại: phần đầu cao nên chỉ thanh
          tìm / lọc dính — khối này thành `contents` để thanh tìm dính theo cả trang. */}
      <div className="max-md:contents md:sticky md:top-0 md:z-20 md:-mx-4 md:flex md:flex-col md:gap-3.5 md:bg-background md:px-4 md:pb-2 md:shadow-[0_10px_10px_-10px_rgba(0,0,0,0.15)]">
        <section className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-xl border bg-background p-4">
          <div className="min-w-0 flex-[1_1_260px]">
            <h1 className="text-lg font-semibold [overflow-wrap:anywhere] [text-wrap:balance]">
              {title}
            </h1>
            {menuDetailData?.branch?.name && (
              <p className="text-sm text-muted-foreground [overflow-wrap:anywhere]">
                {menuDetailData.branch.name}
              </p>
            )}
            {menuDetailData && (
              <div className="mt-2 flex flex-wrap gap-1.5 text-xs tabular-nums">
                <span className="rounded-full bg-muted px-2.5 py-0.5 text-muted-foreground">
                  {t('menu.detailItemCount', { count: counts.all })}
                </span>
                <span className="rounded-full bg-muted px-2.5 py-0.5 text-muted-foreground">
                  {t('menu.detailLimitedCount', { count: counts.limited })}
                </span>
                {counts.low > 0 && (
                  <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300">
                    {t('menu.detailLowCount', { count: counts.low })}
                  </span>
                )}
                {counts.locked > 0 && (
                  <span className="rounded-full bg-destructive/10 px-2.5 py-0.5 text-destructive">
                    {t('menu.detailLockedCount', { count: counts.locked })}
                  </span>
                )}
              </div>
            )}
          </div>
          {menuDetailData && (
            <div className="flex flex-wrap gap-2">
              {canSync && (
                <Button variant="outline" onClick={() => setIsApplyOpen(true)}>
                  {t('menu.applyToOtherMenus')}
                </Button>
              )}
              <AddMenuItemsDialog
                branchSlug={menuDetailData.branch.slug}
                menuSlug={menuDetailData.slug}
                existingProductSlugs={existingProductSlugs}
                onAdded={handleChanged}
              />
            </div>
          )}
          {/* mẫu ↔ thực đơn theo ngày; nằm trong thẻ đầu (điện thoại: cuộn đi cùng thẻ) */}
          {menuDetailData && (
            <MenuRelationLine menu={menuDetailData} canSync={canSync} />
          )}
        </section>

        {canSync && menuDetailData && showSyncBanner && (
          <MenuSyncBanner
            differentCount={differentCount}
            resetKey={lastEditedAt}
            onApply={() => setIsApplyOpen(true)}
          />
        )}

        {menuDetailData && (
          <div className="flex flex-col gap-3.5 max-md:sticky max-md:top-0 max-md:z-20 max-md:-mx-2 max-md:bg-background max-md:px-2 max-md:py-2 max-md:shadow-[0_10px_10px_-10px_rgba(0,0,0,0.15)]">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-2">
              <div className="relative min-w-0 flex-[1_1_240px]">
                <Search
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                />
                <Input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={t('menu.detailSearchPlaceholder')}
                  aria-label={t('menu.detailSearchPlaceholder')}
                  className="pl-9"
                />
              </div>
              <div
                role="group"
                aria-label={t('menu.filter')}
                className="flex flex-wrap gap-1.5"
              >
                {FILTERS.map(({ key, label }) => (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={filter === key}
                    className={chipClass(filter === key)}
                    onClick={() => setFilter(key)}
                  >
                    {t(label)}
                    <span className="ml-1 tabular-nums opacity-70">
                      {counts[key]}
                    </span>
                  </button>
                ))}
              </div>
              {canBulkSelect && (allItems.length > 0 || isSelecting) && (
                <button
                  ref={selectToggleRef}
                  type="button"
                  aria-pressed={isSelecting}
                  className={cn(
                    chipClass(isSelecting),
                    'inline-flex items-center gap-1.5',
                  )}
                  onClick={() =>
                    isSelecting ? exitSelection() : setIsSelecting(true)
                  }
                >
                  <ListChecks aria-hidden="true" className="h-4 w-4" />
                  {t('menu.bulkSelectMode')}
                </button>
              )}
            </div>

            {hasVisibleItems && (
              <div
                aria-hidden="true"
                className={cn(
                  'hidden gap-3 px-4 text-xs text-muted-foreground min-[720px]:grid',
                  isSelecting ? SELECT_ROW_GRID : ROW_GRID,
                )}
              >
                {isSelecting && <span />}
                <span className="col-span-2">{t('menu.detailColItem')}</span>
                <span>{t('menu.detailColStock')}</span>
                {/* chế độ chọn ẩn công tắc khoá */}
                <span>{!isSelecting && t('menu.detailColLock')}</span>
                <span />
              </div>
            )}
          </div>
        )}
      </div>

      {!menuDetailData ? (
        <div className="flex h-[calc(100vh-280px)] items-center justify-center">
          <p className="text-muted-foreground">
            {isToday ? t('menu.noTodayMenu') : t('menu.noMenuItems')}
          </p>
        </div>
      ) : (
        <>
          {hasVisibleItems ? (
            <>
              <div className="flex flex-col gap-3">
                {groups.map((group) => {
                  const name =
                    group.key === DELETED_PRODUCT_GROUP_KEY
                      ? t('menu.deletedProductGroup')
                      : (group.name ?? t('menu.detailGroupOther'))
                  const heading = (
                    <h2
                      className={cn(
                        'flex justify-between gap-2 py-2.5 text-[13px] font-semibold uppercase tracking-wide',
                        isSelecting ? 'min-w-0 flex-1' : 'bg-muted px-4',
                      )}
                    >
                      <span className="min-w-0 [overflow-wrap:anywhere]">
                        {name}
                      </span>
                      <span className="shrink-0 font-medium normal-case tracking-normal text-muted-foreground">
                        {t('menu.detailGroupCount', {
                          count: group.items.length,
                        })}
                      </span>
                    </h2>
                  )
                  // ô "chọn cả nhóm" theo các món đang hiện (sau tìm / lọc) của nhóm
                  const groupSlugs = group.items.map((i) => i.slug)
                  const groupSelected = groupSlugs.filter((slug) =>
                    selected.has(slug),
                  ).length
                  const groupChecked =
                    groupSelected === 0
                      ? false
                      : groupSelected === groupSlugs.length
                        ? true
                        : 'indeterminate'
                  return (
                    <section
                      key={group.key}
                      aria-label={isGrouped ? name : undefined}
                      className="overflow-hidden rounded-xl border bg-background"
                    >
                      {isGrouped &&
                        (isSelecting ? (
                          // ô tick nằm ngoài h2 để tên tiêu đề không lẫn nhãn ô tick
                          <div className="flex items-center gap-3 bg-muted px-4">
                            <Checkbox
                              checked={groupChecked}
                              onCheckedChange={(v) =>
                                setItemsSelected(groupSlugs, v === true)
                              }
                              aria-label={t('menu.bulkSelectGroupAria', {
                                name,
                              })}
                              className={GROUP_CHECKBOX_CLASS}
                            />
                            {heading}
                          </div>
                        ) : (
                          heading
                        ))}
                      {group.items.map((item) => (
                        <MenuItemRow
                          key={item.slug}
                          item={item}
                          menuSlug={menuDetailData.slug}
                          onChanged={handleChanged}
                          selectable={isSelecting}
                          selected={selected.has(item.slug)}
                          onSelectedChange={(v) =>
                            setItemsSelected([item.slug], v)
                          }
                        />
                      ))}
                    </section>
                  )
                })}
              </div>
            </>
          ) : (
            <div className="rounded-xl border border-dashed bg-background px-4 py-8 text-center text-muted-foreground">
              {allItems.length > 0
                ? t('menu.detailNoMatch')
                : t('menu.detailEmpty')}
            </div>
          )}

          {isSelecting && (
            // dính đáy vùng cuộn, nằm trong luồng (cuộn hết thì đứng sau nhóm cuối, không che hàng)
            <section
              aria-label={t('menu.bulkSelectMode')}
              className="sticky bottom-0 z-10 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-t-xl border bg-background px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3 shadow-[0_-4px_12px_rgba(0,0,0,0.08)]"
            >
              <div className="flex min-w-0 flex-[1_1_200px] flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                <span aria-live="polite" className="font-semibold tabular-nums">
                  {t('menu.bulkSelectedCount', { count: selectedCount })}
                </span>
                {unselectedVisibleCount > 0 && (
                  <button
                    type="button"
                    className="rounded text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    onClick={() =>
                      setItemsSelected(
                        visibleItems.map((i) => i.slug),
                        true,
                      )
                    }
                  >
                    {t('menu.bulkSelectAllVisible', {
                      count: visibleItems.length,
                    })}
                  </button>
                )}
                {selectedCount > 0 && (
                  <button
                    type="button"
                    className="rounded text-muted-foreground underline-offset-2 hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    onClick={() => setSelected(new Set())}
                  >
                    {t('menu.bulkClearSelection')}
                  </button>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                {canBulkLock && (
                  <>
                    <Button
                      type="button"
                      variant="outline"
                      className="gap-1.5"
                      disabled={toLock.length === 0 || isLockRunning}
                      aria-busy={lockingAs === true}
                      onClick={() => runBulkLock(true)}
                    >
                      {lockingAs === true ? (
                        <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" />
                      ) : (
                        <Lock className="h-4 w-4" />
                      )}
                      {t(
                        lockingAs === true
                          ? 'menu.bulkLockRunning'
                          : 'menu.bulkLockButton',
                        { count: toLock.length },
                      )}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      className="gap-1.5"
                      disabled={toUnlock.length === 0 || isLockRunning}
                      aria-busy={lockingAs === false}
                      onClick={() => runBulkLock(false)}
                    >
                      {lockingAs === false ? (
                        <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" />
                      ) : (
                        <LockOpen className="h-4 w-4" />
                      )}
                      {t(
                        lockingAs === false
                          ? 'menu.bulkUnlockRunning'
                          : 'menu.bulkUnlockButton',
                        { count: toUnlock.length },
                      )}
                    </Button>
                  </>
                )}
                {canBulkDelete && (
                  <Button
                    type="button"
                    variant="destructive"
                    disabled={selectedCount === 0 || isLockRunning}
                    onClick={() => setIsBulkDeleteOpen(true)}
                  >
                    {t('menu.bulkDeleteButton', { count: selectedCount })}
                  </Button>
                )}
                <Button
                  type="button"
                  variant="outline"
                  disabled={isLockRunning}
                  onClick={exitSelection}
                >
                  {t('menu.bulkSelectDone')}
                </Button>
              </div>
            </section>
          )}
        </>
      )}

      {menuDetailData && (
        <BulkDeleteMenuItemsDialog
          open={isBulkDeleteOpen}
          onOpenChange={setIsBulkDeleteOpen}
          menuSlug={menuDetailData.slug}
          items={selectedItems.map((i) => ({
            slug: i.slug,
            // product null = sản phẩm đã bị xoá (dữ liệu cũ)
            name: i.product?.name ?? t('menu.deletedProductName'),
          }))}
          onFinished={handleBulkDeleteFinished}
        />
      )}

      {canSync && menuDetailData && (
        <ApplyMenuItemsDialog
          sourceSlug={menuDetailData.slug}
          sourceLabel={sourceLabel}
          changes={sessionChanges}
          open={isApplyOpen}
          onOpenChange={setIsApplyOpen}
          onApplied={() => setBannerHiddenAt(Date.now())}
        />
      )}
    </div>
  )
}
