import { useEffect } from 'react'
import { Loader2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router-dom'

import { ScrollArea, Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui'
import { SystemHorizontalCatalogSelect, SystemTableSelectInUpdateOrder } from '../select'
import { SystemMenuInUpdateOrderTabscontent } from '../tabscontent'
import { IOrder, OrderTypeEnum } from '@/types'
import { useOrderFlowStore } from '@/stores'
import { useSystemMenuGroups } from './use-system-menu-groups'
import { SystemMapAddressSelectorInUpdateOrder } from '@/app/system/update-order/components'

interface SystemMenuInUpdateOrderTabsProps {
  type: string
  order: IOrder
  onSubmit: () => void
}

export function SystemMenuInUpdateOrderTabs({ type, order, onSubmit }: SystemMenuInUpdateOrderTabsProps) {
  const { t } = useTranslation(['menu'])
  const [searchParams, setSearchParams] = useSearchParams()
  const { getOrderItems } = useOrderFlowStore()
  const orderItems = getOrderItems()
  const updatingOrder = orderItems?.updateDraft

  const activeTab = searchParams.get('tab') || 'menu'

  const {
    selectedCatalog,
    handleSelectCatalog,
    sortedCatalogs,
    groupedMenuItems,
    isLoading,
    isFetchingNextPage,
    hasNextPage,
    hasItems,
    loadMoreRef,
  } = useSystemMenuGroups()

  // Handle tab change by updating URL
  const handleTabChange = (tab: string) => {
    setSearchParams({ tab }, { replace: true })
  }

  useEffect(() => {
    if (updatingOrder?.type === OrderTypeEnum.TAKE_OUT && searchParams.get('tab') !== 'menu') {
      handleTabChange('menu')
    }
    // ✅ Removed unnecessary reinitialize - this was causing timeLeftTakeOut to be reset
    // The initializeUpdating should only be called when absolutely necessary, not on every type change
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [updatingOrder?.type])

  return (
    <Tabs value={activeTab} onValueChange={handleTabChange}>
      <div className="flex sticky top-0 z-20 flex-wrap gap-4 items-center py-2 bg-white shadow-sm dark:bg-background">
        <TabsList className="grid grid-cols-2 gap-3 sm:grid-cols-5 xl:grid-cols-6">
          {type === OrderTypeEnum.AT_TABLE && (
            <TabsTrigger value="table" className="flex justify-center">
              {t('menu.table')}
            </TabsTrigger>
          )}
          {type === OrderTypeEnum.DELIVERY && (
            <TabsTrigger value="delivery" className="flex justify-center">
              {t('order.deliveryAddress')}
            </TabsTrigger>
          )}
          <TabsTrigger value="menu" className="flex justify-center">
            {t('menu.menu')}
          </TabsTrigger>
        </TabsList>
      </div>

      {type === OrderTypeEnum.AT_TABLE && (
        <TabsContent value="table" className="p-0">
          <SystemTableSelectInUpdateOrder order={order} />
        </TabsContent>
      )}

      {type === OrderTypeEnum.DELIVERY && (
        <TabsContent value="delivery" className="p-0 h-full">
          <div className="flex flex-col gap-3">
            <SystemMapAddressSelectorInUpdateOrder onSubmit={onSubmit} />
          </div>
        </TabsContent>
      )}

      <TabsContent value="menu" className="p-0 pb-4 mt-0 w-full">
        {/* Sticky CatalogSelect chỉ trong tab này — giống màn tạo đơn */}
        <div className="overflow-x-auto sticky top-14 z-20 py-2 w-full bg-white dark:bg-background">
          <SystemHorizontalCatalogSelect
            defaultValue={selectedCatalog}
            onChange={handleSelectCatalog}
            catalogs={sortedCatalogs}
          />
        </div>

        {/* Scrollable nội dung menu */}
        <ScrollArea className="w-full h-full">
          <SystemMenuInUpdateOrderTabscontent groupedItems={groupedMenuItems} isLoading={isLoading} />

          <div ref={loadMoreRef} className="flex justify-center items-center py-6">
            {isFetchingNextPage && (
              <Loader2 className="w-6 h-6 animate-spin text-primary" />
            )}
            {!hasNextPage && hasItems && (
              <p className="text-sm text-muted-foreground">{t('menu.noMoreData')}</p>
            )}
          </div>
        </ScrollArea>
      </TabsContent>
    </Tabs>
  )
}
