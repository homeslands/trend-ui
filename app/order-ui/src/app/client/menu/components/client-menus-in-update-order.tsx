import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { SkeletonMenuList } from '@/components/app/skeleton'
import { IMenuItem, ISpecificMenu } from '@/types'
import { ClientMenuItem } from './client-menu-item'
import { MenuItemOptions } from './menu-item-options'

interface IClientMenuInUpdateOrderProps {
  menu: ISpecificMenu | undefined
  isLoading: boolean
}

export function ClientMenusInUpdateOrder({ menu, isLoading }: IClientMenuInUpdateOrderProps) {
  const { t } = useTranslation('menu')
  const [optionsItem, setOptionsItem] = useState<IMenuItem | null>(null)

  const menuItems = menu?.menuItems

  if (isLoading) {
    return (
      <div className={`grid grid-cols-2 gap-3 lg:grid-cols-3`}>
        {[...Array(8)].map((_, index) => (
          <SkeletonMenuList key={index} />
        ))}
      </div>
    )
  }

  if (!menuItems || menuItems.length === 0) {
    return <p className="text-center">{t('menu.noData')}</p>
  }

  return (
    <>
      <div className={`grid grid-cols-2 gap-4 lg:grid-cols-3`}>
        {menuItems.map((item) => (
          <ClientMenuItem item={item} key={item.slug} onChooseOptions={setOptionsItem} />
        ))}
      </div>
      <MenuItemOptions item={optionsItem} onClose={() => setOptionsItem(null)} />
    </>
  )
}
