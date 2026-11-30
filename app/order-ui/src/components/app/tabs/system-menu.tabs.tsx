import { useState, useEffect, useRef, useCallback } from 'react'
import { Loader2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router-dom'

import { ScrollArea, Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui'
import { SystemHorizontalCatalogSelect, SystemMapAddressSelect, SystemTableSelect } from '../select'
import { SystemMenuTabscontent } from '../tabscontent'
import { useOrderFlowStore } from '@/stores'
import { OrderTypeEnum } from '@/types'
import { useSystemMenuGroups } from './use-system-menu-groups'

export function SystemMenuTabs() {
  const { t } = useTranslation(['menu'])
  const [searchParams, setSearchParams] = useSearchParams()
  const { getCartItems, initializeOrdering, setOrderingType } = useOrderFlowStore()
  const cartItems = getCartItems()

  const activeTab = searchParams.get('tab') || 'table'

  const [isFirstLoad, setIsFirstLoad] = useState(true)
  const preCartItems = useRef<OrderTypeEnum | null | undefined>(null)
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

  useEffect(() => {
    if (isFirstLoad) {
      setIsFirstLoad(false)
      if (!cartItems?.type) {
        initializeOrdering()
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Handle tab change by updating URL
  const handleTabChange = useCallback((tab: string) => {
    setSearchParams({ tab }, { replace: true })
  }, [setSearchParams])

  useEffect(() => {
    if (cartItems?.type === OrderTypeEnum.TAKE_OUT) {
      handleTabChange('menu')
    } else if (cartItems?.type === OrderTypeEnum.AT_TABLE && !isFirstLoad && preCartItems.current) {
      handleTabChange('table')
    } else if (cartItems?.type === OrderTypeEnum.DELIVERY && !isFirstLoad && preCartItems.current) {
      handleTabChange('delivery')
    }
    preCartItems.current = cartItems?.type
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cartItems?.type])

  // Guard: if no owner or owner is default-customer, ensure delivery is not active
  useEffect(() => {
    const noOwner = !cartItems?.ownerFullName || !cartItems?.ownerPhoneNumber
    const isDefault = cartItems?.ownerFullName === 'default-customer'
    if ((noOwner || isDefault) && cartItems?.type === OrderTypeEnum.DELIVERY) {
      setOrderingType(OrderTypeEnum.AT_TABLE)
      handleTabChange('table')
    }
  }, [cartItems?.ownerFullName, cartItems?.ownerPhoneNumber, cartItems?.type, setOrderingType, handleTabChange])

  return (
    <Tabs value={activeTab} onValueChange={handleTabChange}>
      {/* TabsList luôn sticky */}
      <div className="flex sticky top-0 z-20 flex-wrap gap-4 items-center py-2 bg-white shadow-sm dark:bg-background">
        <TabsList className="grid grid-cols-2 gap-3 sm:grid-cols-5 xl:grid-cols-6">
          {cartItems?.type === OrderTypeEnum.AT_TABLE && (
            <TabsTrigger value="table" className="flex justify-center">
              {t('menu.table')}
            </TabsTrigger>
          )}
          {cartItems?.type === OrderTypeEnum.DELIVERY && (
            <TabsTrigger value="delivery" className="flex justify-center">
              {t('menu.delivery')}
            </TabsTrigger>
          )}
          <TabsTrigger value="menu" className="flex justify-center">
            {t('menu.menu')}
          </TabsTrigger>
        </TabsList>
      </div>

      {/* Tab Content: Table */}
      {cartItems?.type === OrderTypeEnum.AT_TABLE && (
        <TabsContent value="table" className="p-0 w-full sm:w-[90%] xl:w-full">
          <SystemTableSelect />
        </TabsContent>
      )}

      {/* Tab Content: Delivery */}
      {cartItems?.type === OrderTypeEnum.DELIVERY && (
        <TabsContent value="delivery" className="p-0 w-full sm:w-[90%] xl:w-full">
          <SystemMapAddressSelect />
        </TabsContent>
      )}

      {/* Tab Content: Menu */}
      <TabsContent value="menu" className="p-0 pb-4 mt-0 w-full">
        {/* Sticky CatalogSelect chỉ trong tab này */}
        <div className="overflow-x-auto sticky top-14 z-20 py-2 w-full bg-white dark:bg-background">
          <SystemHorizontalCatalogSelect
            defaultValue={selectedCatalog}
            onChange={handleSelectCatalog}
            catalogs={sortedCatalogs}
          />
        </div>

        {/* Scrollable nội dung menu */}
        <ScrollArea className="w-full h-full">
          <SystemMenuTabscontent groupedItems={groupedMenuItems} isLoading={isLoading} />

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
