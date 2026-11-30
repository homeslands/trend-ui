import { useEffect, useMemo, useRef, useState } from 'react'
import moment from 'moment'
import { CircleXIcon, MapPinIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Helmet } from 'react-helmet'

import { useBranchStore, useMenuFilterStore, useUserStore } from '@/stores'
import { useCatalogs, usePublicSpecificMenu, useSpecificMenu } from '@/hooks'
import { FILTER_VALUE } from '@/constants'
import { IMenuItem, ISpecificMenuRequest } from '@/types'
import {
  buildClientMenuSections,
  filterClientMenuItems,
  formatCurrency,
  hasActivePriceFilter,
} from '@/utils'
import { ClientMenus } from './components'
import ProductNameSearch from './components/product-name-search'
import PriceRangeFilter from './components/price-range-filter'
import { MenuCategoryNav } from './components/menu-category-nav'
import { MenuItemOptions } from './components/menu-item-options'
import { useEnsureOrderingPhase } from './hooks/use-menu-cart'

/** Chiều cao header khách (sticky, h-14) — thanh danh mục dính ngay dưới nó. */
const CLIENT_HEADER_HEIGHT = 56
/** Chip "Tất cả" — mặc định, hiện mọi nhóm */
const ALL_SECTIONS = 'all'

export default function ClientMenuPage() {
  const { t } = useTranslation(['menu'])
  const { t: tProduct } = useTranslation('product')
  const { t: tHelmet } = useTranslation('helmet')
  const { userInfo } = useUserStore()
  const { menuFilter, setMenuFilter } = useMenuFilterStore()
  const { branch } = useBranchStore()
  const [optionsItem, setOptionsItem] = useState<IMenuItem | null>(null)
  const [selectedSectionId, setSelectedSectionId] = useState<string>(ALL_SECTIONS)
  const navRef = useRef<HTMLDivElement>(null)
  const listRef = useRef<HTMLDivElement>(null)

  useEnsureOrderingPhase()

  const hasUser = !!userInfo?.slug

  // Tải cả menu trong một lần (menu quán chỉ vài chục món) — tìm kiếm / lọc giá / chia nhóm
  // làm tại máy, nên danh mục giữ thứ tự cố định và không bị xô khi cuộn như lúc tải từng trang.
  const request: ISpecificMenuRequest = {
    date: menuFilter.date,
    branch: menuFilter.branch,
    slug: menuFilter.menu,
    hasPaging: false,
  }
  const { data: privateMenu, isPending: privatePending } = useSpecificMenu(request, hasUser)
  const { data: publicMenu, isPending: publicPending } = usePublicSpecificMenu(request, !hasUser)
  const { data: catalogs } = useCatalogs()

  const isPending = hasUser ? privatePending : publicPending
  const menuItems = (hasUser ? privateMenu : publicMenu)?.result?.items?.[0]?.menuItems

  const sections = useMemo(() => {
    const filtered = filterClientMenuItems(menuItems ?? [], {
      productName: menuFilter.productName,
      minPrice: menuFilter.minPrice,
      maxPrice: menuFilter.maxPrice,
    })
    return buildClientMenuSections(filtered, catalogs?.result, {
      topSell: tProduct('product.isTopSell'),
      newProduct: tProduct('product.isNew'),
      other: t('menu.otherCategory'),
    })
  }, [menuItems, catalogs?.result, menuFilter.productName, menuFilter.minPrice, menuFilter.maxPrice, t, tProduct])

  // Mặc định "Tất cả"; bấm danh mục thì chỉ hiện nhóm đó. Nhóm đang chọn biến mất
  // (vd. tìm kiếm không còn món nào trong nhóm) thì tự quay về "Tất cả".
  const activeSectionId = sections.some((section) => section.id === selectedSectionId)
    ? selectedSectionId
    : ALL_SECTIONS
  const visibleSections =
    activeSectionId === ALL_SECTIONS
      ? sections
      : sections.filter((section) => section.id === activeSectionId)
  const uniqueItemCount = new Set(sections.flatMap((section) => section.items.map((item) => item.slug))).size

  const handleSelectSection = (id: string) => {
    setSelectedSectionId(id)
    // Đang cuộn sâu (thanh danh mục đã dính) thì kéo lên đầu danh sách để thấy món của nhóm vừa chọn
    const list = listRef.current
    if (!list) return
    const top = list.getBoundingClientRect().top + window.scrollY - CLIENT_HEADER_HEIGHT - (navRef.current?.offsetHeight ?? 0)
    if (window.scrollY > top) window.scrollTo({ top: Math.max(0, top), behavior: 'smooth' })
  }

  useEffect(() => {
    setMenuFilter((prev) => {
      const next = { ...prev }
      let changed = false

      if (branch?.slug && prev.branch !== branch.slug) {
        next.branch = branch.slug
        changed = true
      }

      const today = moment().format('YYYY-MM-DD')
      if (prev.date !== today) {
        next.date = today
        changed = true
      }

      return changed ? next : prev
    })
  }, [branch?.slug, setMenuFilter])

  const priceFilterActive = hasActivePriceFilter(menuFilter)
  const handleClearPrice = () => {
    setMenuFilter((prev) => ({
      ...prev,
      minPrice: FILTER_VALUE.MIN_PRICE,
      maxPrice: FILTER_VALUE.MAX_PRICE,
    }))
  }

  return (
    <div className="pb-10">
      <Helmet>
        <meta charSet="utf-8" />
        <title>{tHelmet('helmet.menu.title')}</title>
        <meta name="description" content={tHelmet('helmet.menu.title')} />
      </Helmet>

      <div className="container flex flex-col gap-3 pt-4 pb-3 sm:flex-row sm:flex-wrap sm:items-end sm:gap-4 sm:pt-8 sm:pb-4">
        <div className="flex-1 min-w-0">
          <h1 className="hidden text-2xl font-bold sm:block">{t('menu.menu')}</h1>
          <p className="flex gap-1.5 items-center mt-0.5 text-sm text-muted-foreground">
            <MapPinIcon className="w-4 h-4 shrink-0 text-primary" aria-hidden="true" />
            <span className="truncate">
              {branch ? `${branch.name} (${branch.address})` : t('menu.noData')}
            </span>
          </p>
        </div>
        <div className="flex gap-2 items-center sm:w-[28rem]">
          <ProductNameSearch />
          <PriceRangeFilter />
        </div>
        {priceFilterActive && (
          <button
            type="button"
            onClick={handleClearPrice}
            aria-label={t('menu.clearPriceFilter')}
            className="inline-flex gap-1.5 items-center self-start px-3 h-9 text-sm font-semibold rounded-full border border-dashed sm:basis-full sm:w-fit border-primary bg-primary/10 text-primary"
          >
            {t('menu.priceFilterChip', {
              range: `${formatCurrency(menuFilter.minPrice)} – ${formatCurrency(menuFilter.maxPrice)}`,
            })}
            <CircleXIcon className="w-4 h-4" aria-hidden="true" />
          </button>
        )}
      </div>

      <MenuCategoryNav
        ref={navRef}
        sections={[
          { id: ALL_SECTIONS, title: t('menu.all'), count: uniqueItemCount },
          ...sections.map((section) => ({
            id: section.id,
            title: section.title,
            count: section.items.length,
          })),
        ]}
        activeId={activeSectionId}
        onSelect={handleSelectSection}
      />

      <div ref={listRef} className="container pt-2 sm:pt-6">
        <ClientMenus sections={visibleSections} isLoading={isPending} onChooseOptions={setOptionsItem} />
      </div>

      <MenuItemOptions item={optionsItem} onClose={() => setOptionsItem(null)} />
    </div>
  )
}
