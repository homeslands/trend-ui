import { useMemo, useState } from 'react'
import moment from 'moment'
import { CircleXIcon, Search } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Input } from '@/components/ui'
import { useBranchStore, useUserStore } from '@/stores'
import { useCatalogs, usePublicSpecificMenu, useSpecificMenu } from '@/hooks'
import { IMenuItem } from '@/types'
import { buildClientMenuSections, filterClientMenuItems } from '@/utils'
import { ClientMenus } from '@/app/client/menu/components'
import { MenuCategoryNav } from '@/app/client/menu/components/menu-category-nav'
import { MenuItemOptions } from '@/app/client/menu/components/menu-item-options'
import { MenuCartTargetContext } from '@/app/client/menu/hooks/use-menu-cart'

/** Chip "Tất cả" — mặc định, hiện mọi nhóm */
const ALL_SECTIONS = 'all'

/**
 * Menu của màn sửa đơn (khách): cùng giao diện với trang menu — nhóm theo danh mục, thanh chip
 * danh mục, tìm món, thẻ món có nút +/− và bảng chọn size. Món được thêm vào bản nháp của đơn
 * đang sửa (MenuCartTargetContext = 'draft'), không vào giỏ tạo đơn.
 */
export function ClientMenuTabscontent() {
  const { t } = useTranslation('menu')
  const { t: tProduct } = useTranslation('product')
  const { branch } = useBranchStore()
  const { userInfo } = useUserStore()
  const [optionsItem, setOptionsItem] = useState<IMenuItem | null>(null)
  const [selectedSectionId, setSelectedSectionId] = useState<string>(ALL_SECTIONS)
  // Tìm món chỉ trong màn này — không dùng bộ lọc chung của trang menu để khỏi ảnh hưởng nhau
  const [keyword, setKeyword] = useState('')

  const hasUser = !!userInfo?.slug
  const request = {
    date: moment().format('YYYY-MM-DD'),
    branch: branch?.slug,
    hasPaging: false,
  }
  const { data: privateMenu, isPending: privatePending } = useSpecificMenu(request, hasUser)
  const { data: publicMenu, isPending: publicPending } = usePublicSpecificMenu(request, !hasUser)
  const { data: catalogs } = useCatalogs()

  const isPending = hasUser ? privatePending : publicPending
  const menuItems = (hasUser ? privateMenu : publicMenu)?.result?.items?.[0]?.menuItems

  const sections = useMemo(() => {
    const filtered = filterClientMenuItems(menuItems ?? [], { productName: keyword })
    return buildClientMenuSections(filtered, catalogs?.result, {
      topSell: tProduct('product.isTopSell'),
      newProduct: tProduct('product.isNew'),
      other: t('menu.otherCategory'),
    })
  }, [menuItems, catalogs?.result, keyword, t, tProduct])

  // Nhóm đang chọn biến mất (vd. tìm không còn món nào trong nhóm) thì tự quay về "Tất cả"
  const activeSectionId = sections.some((section) => section.id === selectedSectionId)
    ? selectedSectionId
    : ALL_SECTIONS
  const visibleSections =
    activeSectionId === ALL_SECTIONS
      ? sections
      : sections.filter((section) => section.id === activeSectionId)
  const uniqueItemCount = new Set(sections.flatMap((section) => section.items.map((item) => item.slug))).size

  return (
    <MenuCartTargetContext.Provider value="draft">
      <div className="flex flex-col gap-3 pr-2 w-full">
        <div className="relative w-full sm:max-w-sm">
          <Search className="absolute left-3.5 top-1/2 w-4 h-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input
            type="search"
            aria-label={t('menu.searchProduct')}
            placeholder={t('menu.searchProduct')}
            className="pr-10 pl-10 w-full h-11 rounded-full bg-white dark:bg-transparent [&::-webkit-search-cancel-button]:hidden"
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
          />
          {keyword && (
            <button
              type="button"
              aria-label={t('menu.clearSearch')}
              onClick={() => setKeyword('')}
              className="flex absolute right-1 top-1/2 justify-center items-center w-9 h-9 rounded-full -translate-y-1/2 text-muted-foreground hover:text-primary"
            >
              <CircleXIcon className="w-4 h-4" />
            </button>
          )}
        </div>

        <MenuCategoryNav
          sections={[
            { id: ALL_SECTIONS, title: t('menu.all'), count: uniqueItemCount },
            ...sections.map((section) => ({
              id: section.id,
              title: section.title,
              count: section.items.length,
            })),
          ]}
          activeId={activeSectionId}
          onSelect={setSelectedSectionId}
        />

        <ClientMenus sections={visibleSections} isLoading={isPending} onChooseOptions={setOptionsItem} />
      </div>

      <MenuItemOptions item={optionsItem} onClose={() => setOptionsItem(null)} />
    </MenuCartTargetContext.Provider>
  )
}
