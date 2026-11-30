import { useMemo, useState } from 'react'
import moment from 'moment'

import { SkeletonMenuList } from '@/components/app/skeleton'
import { usePublicSpecificMenu, useSpecificMenu } from '@/hooks'
import { useBranchStore, useUserStore } from '@/stores'
import { IMenuItem } from '@/types'
import { sortAvailableFirst } from '@/utils'
import { ClientMenuItem } from '@/app/client/menu/components/client-menu-item'
import { MenuItemOptions } from '@/app/client/menu/components/menu-item-options'

const MAX_RELATED = 8

interface IRelatedMenuItemsProps {
  /** slug món đang xem (menu item) — bỏ khỏi danh sách */
  currentSlug: string
  catalogSlug: string
}

/** Món cùng danh mục, dùng lại thẻ món của trang menu (nút "+" / bảng chọn size). */
export default function RelatedMenuItems({ currentSlug, catalogSlug }: IRelatedMenuItemsProps) {
  const { branch } = useBranchStore()
  const { userInfo } = useUserStore()
  const hasUser = !!userInfo?.slug
  const [optionsItem, setOptionsItem] = useState<IMenuItem | null>(null)

  const request = {
    date: moment().format('YYYY-MM-DD'),
    branch: branch?.slug,
    catalog: catalogSlug,
    hasPaging: false,
  }
  const { data: privateMenu, isPending: privatePending } = useSpecificMenu(request, hasUser)
  const { data: publicMenu, isPending: publicPending } = usePublicSpecificMenu(request, !hasUser)
  const isPending = hasUser ? privatePending : publicPending
  const menuItems = (hasUser ? privateMenu : publicMenu)?.result?.items?.[0]?.menuItems

  const items = useMemo(
    () =>
      sortAvailableFirst((menuItems ?? []).filter((item) => item.slug !== currentSlug)).slice(0, MAX_RELATED),
    [menuItems, currentSlug],
  )

  if (isPending) {
    return (
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
        {[...Array(4)].map((_, index) => (
          <SkeletonMenuList key={index} />
        ))}
      </div>
    )
  }

  if (items.length === 0) return null

  return (
    <>
      <div className="flex flex-col gap-2 sm:grid sm:grid-cols-2 sm:gap-4 md:grid-cols-3 lg:grid-cols-4">
        {items.map((item) => (
          <ClientMenuItem key={item.slug} item={item} onChooseOptions={setOptionsItem} />
        ))}
      </div>
      <MenuItemOptions item={optionsItem} onClose={() => setOptionsItem(null)} />
    </>
  )
}
