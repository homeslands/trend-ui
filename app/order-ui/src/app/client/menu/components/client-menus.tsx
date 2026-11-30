import { useTranslation } from 'react-i18next'

import { SkeletonMenuList } from '@/components/app/skeleton'
import { IMenuItem } from '@/types'
import { IClientMenuSection, upperFirst } from '@/utils'
import { ClientMenuItem } from './client-menu-item'

interface IClientMenusProps {
  sections: IClientMenuSection[]
  isLoading: boolean
  onChooseOptions: (item: IMenuItem) => void
}

const sectionElementId = (id: string) => `menu-section-${id}`

/** Menu chia nhóm theo thứ tự cố định (Bán chạy, Món mới, các danh mục) — trang truyền vào mọi nhóm hoặc chỉ nhóm đang chọn. */
export function ClientMenus({ sections, isLoading, onChooseOptions }: IClientMenusProps) {
  const { t } = useTranslation('menu')

  if (isLoading) {
    return (
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
        {[...Array(8)].map((_, index) => (
          <SkeletonMenuList key={index} />
        ))}
      </div>
    )
  }

  if (sections.length === 0) {
    return (
      <div className="flex flex-col gap-1 items-center py-16 text-center">
        <p className="font-semibold">{t('menu.noMatchingItems')}</p>
        <p className="text-sm text-muted-foreground">{t('menu.noMatchingItemsHint')}</p>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-6 sm:gap-10">
      {sections.map((section) => (
        <section
          key={section.id}
          id={sectionElementId(section.id)}
          aria-labelledby={`${sectionElementId(section.id)}-title`}
        >
          <h2
            id={`${sectionElementId(section.id)}-title`}
            className="flex gap-2 items-baseline mb-2.5 text-lg font-bold sm:mb-4 sm:text-xl"
          >
            {upperFirst(section.title)}
            <span className="text-sm font-medium text-muted-foreground">
              {t('menu.sectionItemCount', { count: section.items.length })}
            </span>
          </h2>
          <div className="flex flex-col gap-2 sm:grid sm:grid-cols-2 sm:gap-4 md:grid-cols-3 lg:grid-cols-4">
            {section.items.map((item) => (
              <ClientMenuItem key={`${section.id}-${item.slug}`} item={item} onChooseOptions={onChooseOptions} />
            ))}
          </div>
        </section>
      ))}
    </div>
  )
}
