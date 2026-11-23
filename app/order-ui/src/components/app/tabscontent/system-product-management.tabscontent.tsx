import { useRef } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'

import { CatalogTab, SizeTab, ProductTab } from '@/app/system/products'
import { useProducts } from '@/hooks'
import { cn } from '@/lib/utils'

type SubTab = 'product' | 'catalog' | 'size'

const SUB_TABS: SubTab[] = ['product', 'catalog', 'size']

export function SystemProductManagementTabsContent() {
  const { t } = useTranslation(['product'])
  const [searchParams, setSearchParams] = useSearchParams()
  const raw = searchParams.get('subTab')
  const subTab: SubTab = raw === 'catalog' || raw === 'size' ? raw : 'product'
  // Cùng query key với ProductTab → dùng chung cache, không gọi thêm
  const { data } = useProducts({ hasPaging: false }, true)
  const productCount = data?.result?.items?.length
  // Nhóm nút được dựng lại ở chỗ khác khi đổi subTab → trả focus về nút vừa bấm
  const refocus = useRef(false)

  const handleChange = (value: SubTab) => {
    if (value === subTab) return
    refocus.current = true
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        next.set('subTab', value)
        return next
      },
      { replace: true },
    )
  }

  const focusIfNeeded = (el: HTMLButtonElement | null) => {
    if (el && refocus.current) {
      refocus.current = false
      el.focus()
    }
  }

  const group = (
    <div
      role="group"
      aria-label={t('product.listSubTabs')}
      className="inline-flex overflow-hidden rounded-md border"
    >
      {SUB_TABS.map((value) => (
        <button
          key={value}
          ref={subTab === value ? focusIfNeeded : undefined}
          type="button"
          aria-pressed={subTab === value}
          onClick={() => handleChange(value)}
          className={cn(
            'px-3 py-1.5 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary',
            subTab === value ? 'bg-foreground text-background' : 'bg-background hover:bg-muted',
          )}
        >
          {t(`tab.${value}`)}
          {value === 'product' && productCount !== undefined && (
            <>
              {' '}
              <span className="ml-0.5 tabular-nums opacity-75">{productCount}</span>
            </>
          )}
        </button>
      ))}
    </div>
  )

  if (subTab === 'product') {
    return (
      <div className="w-full">
        <ProductTab toolbarStart={group} />
      </div>
    )
  }

  return (
    <div className="grid grid-cols-1 gap-6 w-full">
      {/* Cùng vị trí với tab Món ăn: đệm trên của thanh dính (pt-1) + hàng cao bằng nút "Thêm món" (h-9) */}
      <div className="pt-1">
        <div className="flex min-h-9 items-center justify-start">{group}</div>
      </div>
      {subTab === 'catalog' ? <CatalogTab /> : <SizeTab />}
    </div>
  )
}
