import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import moment from 'moment'

import { useCatalogStore, useUserStore } from '@/stores'
import { FilterState, IGroupedMenuItem } from '@/types'
import { flattenSpecificMenuPages, useCatalogs, useSpecificMenuInfinite } from '@/hooks'
import { MENU_PAGE_SIZE } from '@/constants'

/**
 * Menu theo danh mục cho màn nhân viên (tạo đơn và sửa đơn): tải từng trang khi cuộn,
 * danh mục xếp theo tên, lọc theo danh mục đang chọn.
 */
export function useSystemMenuGroups() {
  const { userInfo } = useUserStore()
  const { catalog } = useCatalogStore()

  const [filters, setFilters] = useState<FilterState>({
    date: moment().format('YYYY-MM-DD'),
    branch: userInfo?.branch?.slug,
    catalog: catalog?.slug,
    productName: '',
  })
  const {
    data: specificMenu,
    isLoading,
    isFetchingNextPage,
    hasNextPage,
    fetchNextPage,
  } = useSpecificMenuInfinite(
    { ...filters, size: MENU_PAGE_SIZE, hasPaging: true },
    !!userInfo?.slug,
  )
  const specificMenuResult = flattenSpecificMenuPages(specificMenu?.pages)

  const { data: catalogsData, isLoading: isLoadingCatalogs } = useCatalogs()

  const sortedCatalogs = useMemo(() => {
    return [...(catalogsData?.result ?? [])].sort((a, b) => (a.name || '').localeCompare(b.name || ''))
  }, [catalogsData?.result])

  const sortedMenuItems = useMemo(() => {
    const items = specificMenuResult?.menuItems ? [...specificMenuResult.menuItems] : []
    return items.sort((a, b) => {
      // Đưa các mục không bị khóa lên trước
      if (a.isLocked !== b.isLocked) {
        return Number(a.isLocked) - Number(b.isLocked)
      }

      // Coi mục với currentStock = null là "còn hàng" khi isLimit = false
      const aInStock = (a.currentStock !== 0 && a.currentStock !== null) || !a.product.isLimit
      const bInStock = (b.currentStock !== 0 && b.currentStock !== null) || !b.product.isLimit

      // Đưa các mục còn hàng lên trước
      if (aInStock !== bInStock) {
        return Number(bInStock) - Number(aInStock) // Còn hàng trước hết hàng
      }
      if (a.product.catalog.name !== b.product.catalog.name) {
        return a.product.catalog.name.localeCompare(b.product.catalog.name)
      }
      return 0
    })
  }, [specificMenuResult?.menuItems])

  // Recomputed whenever more menu items load, so catalog groups update alongside pagination.
  // Groups stay in the same order as `sortedCatalogs` (not re-sorted by item count) so that
  // loading another page doesn't reshuffle already-rendered catalog sections under the user's scroll.
  const groupedMenuItems = useMemo<IGroupedMenuItem[]>(() => {
    return sortedCatalogs.map((catalog) => ({
      catalog,
      items: sortedMenuItems.filter((item) => item.product.catalog.slug === catalog.slug),
    }))
  }, [sortedCatalogs, sortedMenuItems])

  const observerRef = useRef<IntersectionObserver | null>(null)
  const isIntersectingRef = useRef(false)
  const isFetchingNextPageRef = useRef(isFetchingNextPage)
  const hasNextPageRef = useRef(hasNextPage)
  const fetchNextPageRef = useRef(fetchNextPage)

  useEffect(() => {
    isFetchingNextPageRef.current = isFetchingNextPage
    hasNextPageRef.current = hasNextPage
    fetchNextPageRef.current = fetchNextPage
  }, [isFetchingNextPage, hasNextPage, fetchNextPage])

  const tryLoadMore = useCallback(() => {
    if (isIntersectingRef.current && !isFetchingNextPageRef.current && hasNextPageRef.current) {
      fetchNextPageRef.current()
    }
  }, [])

  // Callback ref instead of a plain object ref + effect: the "menu" tab's content unmounts/
  // remounts when switching to another tab and back, which swaps in a brand-new sentinel DOM
  // node. An effect with static deps would keep observing the stale, detached node forever
  // after that remount, so scrolling would stop loading more pages the second time the tab is
  // visited. A callback ref re-runs on every mount/unmount of the node itself, re-attaching a
  // fresh observer each time.
  const loadMoreRef = useCallback((node: HTMLDivElement | null) => {
    observerRef.current?.disconnect()
    observerRef.current = null
    if (!node) return

    const observer = new IntersectionObserver(
      (entries) => {
        isIntersectingRef.current = entries[0].isIntersecting
        tryLoadMore()
      },
      { threshold: 0.5 },
    )
    observer.observe(node)
    observerRef.current = observer
  }, [tryLoadMore])

  // A short page 1 (fewer items than fit on screen) never scrolls, so the sentinel can stay
  // continuously intersecting without the observer firing again. Re-check once fetch state
  // settles (e.g. hasNextPage flips to true) so pages keep loading until the sentinel is
  // actually pushed off-screen or there's nothing left to fetch.
  useEffect(() => {
    tryLoadMore()
  }, [hasNextPage, isFetchingNextPage, tryLoadMore])

  useEffect(() => {
    setFilters((prev: FilterState) => ({
      ...prev,
      branch: userInfo?.branch?.slug,
      catalog: catalog?.slug,
      productName: '',
    }))
  }, [userInfo?.branch?.slug, catalog?.slug])

  const handleSelectCatalog = (catalog: string) => {
    setFilters((prev: FilterState) => ({
      ...prev,
      catalog: catalog,
    }))
  }

  return {
    selectedCatalog: filters.catalog,
    handleSelectCatalog,
    sortedCatalogs,
    groupedMenuItems,
    isLoading: isLoading || isLoadingCatalogs,
    isFetchingNextPage,
    hasNextPage,
    hasItems: !!specificMenuResult?.menuItems?.length,
    loadMoreRef,
  }
}
