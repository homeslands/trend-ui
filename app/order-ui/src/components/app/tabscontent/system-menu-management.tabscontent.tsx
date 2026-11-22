import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'

import { DataTable, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui'
import { CreateMenuDialog } from '@/components/app/dialog'
import { BranchSelect } from '@/components/app/select'
import { useAllMenus, usePagination } from '@/hooks'
import { useBranchStore } from '@/stores'
import { useMenusColumns } from '@/app/system/menu-management/DataTable/columns'
import { MenusActionOptions } from '@/app/system/menu-management/DataTable/actions'
import { MenuWeekView } from '@/app/system/menu-management/menu-week-view'
import { IMenu } from '@/types'
import { ROUTE } from '@/constants'
import { cn } from '@/lib/utils'

type MenuView = 'week' | 'table'

export function SystemMenuAndProductManagementTabsContent() {
  const { t } = useTranslation(['menu'])
  const { branch } = useBranchStore()
  const [searchParams, setSearchParams] = useSearchParams()
  const [menuTab, setMenuTab] = useState(searchParams.get('menuTab') || 'isTemplate')
  // Cách xem nhớ trong URL, mặc định "Theo tuần"
  const menuView: MenuView =
    searchParams.get('menuView') === 'table' ? 'table' : 'week'

  // Set default menuTab and branch slug in URL
  useEffect(() => {
    const updatedParams = new URLSearchParams(searchParams)
    if (!searchParams.get('menuTab')) {
      updatedParams.set('menuTab', 'isTemplate')
    }
    if (branch?.slug) {
      updatedParams.set('branch', branch.slug)
    }
    setSearchParams(updatedParams)
  }, [branch, setSearchParams, searchParams])

  useEffect(() => {
    setSearchParams((prev) => {
      const newParams = new URLSearchParams(prev)
      newParams.set('menuTab', menuTab)
      return newParams
    })
  }, [setSearchParams, menuTab])

  const handleViewChange = (view: MenuView) => {
    setSearchParams((prev) => {
      const newParams = new URLSearchParams(prev)
      newParams.set('menuView', view)
      return newParams
    })
  }

  const handleTabChange = (value: string) => {
    setMenuTab(value)
  }

  return (
    <div className="grid grid-cols-1 gap-6 w-full">
      <div className="flex flex-wrap gap-2 justify-between items-center">
        <div className="flex flex-wrap gap-2 items-center">
          <div
            role="group"
            aria-label={t('menu.weekViewLabel')}
            className="inline-flex overflow-hidden rounded-md border"
          >
            {(['week', 'table'] as const).map((view) => (
              <button
                key={view}
                type="button"
                aria-pressed={menuView === view}
                onClick={() => handleViewChange(view)}
                className={cn(
                  'px-3 py-1.5 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary',
                  menuView === view
                    ? 'bg-foreground text-background'
                    : 'bg-background hover:bg-muted',
                )}
              >
                {t(view === 'week' ? 'menu.weekViewWeek' : 'menu.weekViewTable')}
              </button>
            ))}
          </div>
          {menuView === 'table' && (
            <Select value={menuTab} onValueChange={handleTabChange}>
              <SelectTrigger className="w-[200px]">
                <SelectValue placeholder={t('menu.isTemplate')} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="isTemplate">{t('menu.isTemplate')}</SelectItem>
                <SelectItem value="notTemplate">{t('menu.noTemplate')}</SelectItem>
              </SelectContent>
            </Select>
          )}
        </div>
        {/* Bảng đã có chi nhánh + "Tạo thực đơn" (MenusActionOptions) → chỉ hiện ở chế độ tuần */}
        {menuView === 'week' && (
          <div className="flex flex-wrap gap-2 items-center">
            <BranchSelect />
            <CreateMenuDialog />
          </div>
        )}
      </div>
      {menuView === 'week' ? (
        <MenuWeekView branchSlug={branch?.slug} />
      ) : (
        <MenuTableView menuTab={menuTab} branchSlug={branch?.slug} />
      )}
    </div>
  )
}

// Bảng như trước; tách riêng để chỉ tải khi đang xem "Danh sách"
function MenuTableView({
  menuTab,
  branchSlug,
}: {
  menuTab: string
  branchSlug?: string
}) {
  const navigate = useNavigate()
  const { pagination, handlePageChange, handlePageSizeChange } = usePagination()

  const { data, isLoading } = useAllMenus({
    order: 'DESC',
    page: pagination.pageIndex,
    pageSize: pagination.pageSize,
    branch: branchSlug,
    isTemplate: menuTab === 'isTemplate',
  })

  const handleRowClick = (row: IMenu) => {
    navigate(`${ROUTE.STAFF_MENU_AND_PRODUCT_MANAGEMENT}/${row.slug}`)
  }

  return (
    <DataTable
      columns={useMenusColumns()}
      data={data?.result.items || []}
      isLoading={isLoading}
      pages={data?.result?.totalPages || 0}
      onPageChange={handlePageChange}
      onPageSizeChange={handlePageSizeChange}
      actionOptions={MenusActionOptions}
      onRowClick={handleRowClick}
    />
  )
}
