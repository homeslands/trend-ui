import SystemMenusInUpdateOrder from '@/app/system/menu/components/system-menus-in-update-order'
import { IGroupedMenuItem } from '@/types'

export function SystemMenuInUpdateOrderTabscontent({ groupedItems, isLoading }: { groupedItems: IGroupedMenuItem[], isLoading?: boolean }) {

  return (
    <div
      className={`flex flex-col w-full`}
    >
      <SystemMenusInUpdateOrder groupedItems={groupedItems} isLoading={isLoading} />
    </div>
  )
}
