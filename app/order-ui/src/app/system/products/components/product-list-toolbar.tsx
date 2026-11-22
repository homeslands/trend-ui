import type { RefObject } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowUpDown, Search, X } from 'lucide-react'

import {
  Button,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui'
import { ProductToolDropdown } from '@/components/app/dropdown'
import { useUserStore } from '@/stores'
import type { ProductSort } from '@/utils'
import { canCreateProduct } from '@/utils/create-product-wizard'

// Bên phải thanh trên: "Nhập / xuất Excel ▾" và nút chính "＋ Thêm món" (theo quyền)
export function ProductListActions({ onCreate }: { onCreate: () => void }) {
  const { t } = useTranslation(['product'])
  const { userInfo } = useUserStore()
  const canCreate = canCreateProduct(userInfo?.role?.name)

  return (
    <div className="ml-auto flex items-center gap-2">
      <ProductToolDropdown />
      {canCreate && (
        <Button type="button" onClick={onCreate}>
          {t('product.listCreate')}
        </Button>
      )}
    </div>
  )
}

const SORTS: { value: ProductSort; key: string }[] = [
  { value: 'new', key: 'product.listSortNew' },
  { value: 'az', key: 'product.listSortAz' },
  { value: 'sold', key: 'product.listSortSold' },
]

type SearchBarProps = {
  inputRef: RefObject<HTMLInputElement>
  search: string
  sort: ProductSort
  onSearchChange: (value: string) => void
  onSortChange: (value: ProductSort) => void
}

// Ô tìm lớn + ô sắp xếp. Esc trong ô tìm xoá từ khoá.
export function ProductListSearchBar({
  inputRef,
  search,
  sort,
  onSearchChange,
  onSortChange,
}: SearchBarProps) {
  const { t } = useTranslation(['product'])
  const currentSortKey = (SORTS.find((s) => s.value === sort) ?? SORTS[0]).key

  const clear = () => {
    onSearchChange('')
    inputRef.current?.focus()
  }

  return (
    // Ô tìm + sắp xếp luôn chung một hàng; màn hẹp thì ô sắp xếp chỉ còn biểu tượng
    <div className="flex items-center gap-2.5">
      <div className="relative min-w-0 flex-1">
        <Search
          aria-hidden
          className="pointer-events-none absolute left-3 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-muted-foreground"
        />
        <Input
          ref={inputRef}
          type="search"
          value={search}
          onChange={(e) => onSearchChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape' && search) {
              e.preventDefault()
              onSearchChange('')
            }
          }}
          placeholder={t('product.listSearchPlaceholder')}
          aria-label={t('product.listSearchLabel')}
          autoComplete="off"
          className="h-[42px] rounded-[10px] bg-background pl-[38px] pr-12 text-base focus-visible:ring-2 focus-visible:ring-primary/30 [&::-webkit-search-cancel-button]:appearance-none"
        />
        <span className="absolute right-2 top-1/2 flex -translate-y-1/2 items-center">
          {search ? (
            <button
              type="button"
              onClick={clear}
              aria-label={t('product.listSearchClear')}
              className="flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <X className="h-4 w-4" />
            </button>
          ) : (
            <kbd className="hidden rounded border border-b-2 bg-muted px-1.5 font-sans text-[11px] text-muted-foreground sm:inline-block">
              /
            </kbd>
          )}
        </span>
      </div>
      <Select value={sort} onValueChange={(v) => onSortChange(v as ProductSort)}>
        <SelectTrigger
          // nhãn kèm giá trị đang chọn để vẫn đọc được khi chỉ hiện biểu tượng
          aria-label={`${t('product.listSortLabel')}: ${t(currentSortKey)}`}
          className="h-[42px] w-auto shrink-0 gap-1.5 rounded-[10px] bg-background sm:min-w-[150px]"
        >
          <ArrowUpDown aria-hidden className="h-4 w-4 sm:hidden" />
          <span className="hidden sm:inline">
            <SelectValue />
          </span>
        </SelectTrigger>
        <SelectContent align="end">
          {SORTS.map((s) => (
            <SelectItem key={s.value} value={s.value}>
              {t(s.key)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}
