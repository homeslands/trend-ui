import { forwardRef, useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'

import { cn } from '@/lib/utils'
import { upperFirst } from '@/utils'

export interface IMenuCategoryNavItem {
  id: string
  title: string
  count: number
}

interface IMenuCategoryNavProps {
  sections: IMenuCategoryNavItem[]
  activeId?: string
  onSelect: (id: string) => void
}

/** Thanh chip danh mục dính dưới header, vuốt ngang; bấm chip để lọc theo nhóm, chip đang chọn luôn được kéo vào tầm nhìn. */
export const MenuCategoryNav = forwardRef<HTMLDivElement, IMenuCategoryNavProps>(
  function MenuCategoryNav({ sections, activeId, onSelect }, ref) {
    const { t } = useTranslation('menu')
    const scrollerRef = useRef<HTMLDivElement>(null)

    useEffect(() => {
      const scroller = scrollerRef.current
      if (!scroller || !activeId) return
      const chip = scroller.querySelector<HTMLElement>(`[data-section-id="${activeId}"]`)
      if (!chip) return
      const left = chip.offsetLeft - scroller.clientWidth / 2 + chip.clientWidth / 2
      scroller.scrollTo?.({ left: Math.max(0, left), behavior: 'smooth' })
    }, [activeId])

    if (sections.length === 0) return null

    return (
      // Nền trùng nền trang khách (bg-muted-foreground/10 phủ trên nền trắng) — phải đặc để che món khi cuộn
      <div ref={ref} className="sticky top-14 z-20 border-b bg-background">
        <nav aria-label={t('menu.categoryNav')} className="bg-muted-foreground/10">
          <div className="container">
            <div
              ref={scrollerRef}
              className="flex overflow-x-auto gap-2 py-2.5 -mx-4 px-4 sm:mx-0 sm:px-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            >
              {sections.map((section) => {
                const active = section.id === activeId
                return (
                  <button
                    key={section.id}
                    type="button"
                    data-section-id={section.id}
                    aria-current={active ? 'true' : undefined}
                    onClick={() => onSelect(section.id)}
                    className={cn(
                      'inline-flex gap-1.5 items-center px-4 h-9 text-sm font-semibold whitespace-nowrap rounded-full border transition-colors shrink-0 sm:h-10',
                      active
                        ? 'border-primary bg-primary/10 text-primary'
                        : 'border-border bg-background text-foreground/80 hover:border-primary/60',
                    )}
                  >
                    {upperFirst(section.title)}
                    <span className={cn('text-xs font-medium', active ? 'text-primary/80' : 'text-muted-foreground')}>
                      {section.count}
                    </span>
                  </button>
                )
              })}
            </div>
          </div>
        </nav>
      </div>
    )
  },
)
