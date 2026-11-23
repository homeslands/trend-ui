import { useTranslation } from 'react-i18next'

import { Skeleton } from '@/components/ui'
import { cn } from '@/lib/utils'
import { ROW_CLASS, ROW_GRID } from './menu-item-row'

const GROUP_ROWS = [4, 3]

/**
 * Khung chờ của trang chi tiết thực đơn / "Menu hôm nay": cùng bố cục với trang thật
 * (thẻ đầu trang, thanh tìm + lọc, nhóm danh mục với các dòng món cùng lưới cột).
 */
export function MenuDetailSkeleton() {
  const { t } = useTranslation(['common'])
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label={t('common.loading', { ns: 'common' })}
      data-testid="menu-detail-skeleton"
      className="flex flex-col gap-3.5"
    >
      {/* Thẻ đầu trang: tiêu đề, địa chỉ, nhãn số món, nút bên phải, dòng liên hệ mẫu */}
      <div
        data-testid="menu-detail-skeleton-header"
        className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-xl border bg-background p-4"
      >
        <div className="flex min-w-0 flex-[1_1_260px] flex-col gap-2">
          <Skeleton className="h-6 w-3/5 max-w-72" />
          <Skeleton className="h-4 w-4/5 max-w-96" />
          <div className="mt-1 flex gap-1.5">
            <Skeleton className="h-5 w-16 rounded-full" />
            <Skeleton className="h-5 w-24 rounded-full" />
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Skeleton className="h-10 w-36 sm:w-44" />
          <Skeleton className="h-10 w-24 sm:w-28" />
        </div>
        <div className="flex w-full items-center gap-2 border-t border-dashed pt-3">
          <Skeleton className="h-4 w-28" />
          <Skeleton className="h-6 w-40 rounded-full" />
        </div>
      </div>

      {/* Thanh tìm + chip lọc */}
      <div
        data-testid="menu-detail-skeleton-toolbar"
        className="flex flex-wrap items-center gap-x-2.5 gap-y-2"
      >
        <Skeleton className="h-10 min-w-0 flex-[1_1_240px]" />
        <div className="flex flex-wrap gap-1.5">
          {[16, 20, 24, 20].map((w, i) => (
            <Skeleton key={i} className="h-8 rounded-full" style={{ width: `${w * 4}px` }} />
          ))}
        </div>
      </div>

      {/* Nhóm danh mục */}
      {GROUP_ROWS.map((rows, g) => (
        <div
          key={g}
          data-testid="menu-detail-skeleton-group"
          className="overflow-hidden rounded-xl border bg-background"
        >
          <div className="flex items-center justify-between bg-muted px-4 py-2.5">
            <Skeleton className="h-4 w-24 bg-muted-foreground/15" />
            <Skeleton className="h-4 w-12 bg-muted-foreground/15" />
          </div>
          {Array.from({ length: rows }, (_, r) => (
            <div
              key={r}
              data-testid="menu-detail-skeleton-row"
              className={cn(ROW_CLASS, ROW_GRID)}
            >
              <Skeleton className="h-12 w-12 rounded-md" />
              <div className="flex min-w-0 flex-col gap-1.5">
                <Skeleton className="h-4 w-3/5" />
                <Skeleton className="h-3 w-2/5" />
              </div>
              {/* Tồn kho + khoá bán: chỉ từ 720px như dòng thật */}
              <div className="hidden flex-col gap-1.5 min-[720px]:flex">
                <Skeleton className="h-4 w-24" />
                <Skeleton className="h-1.5 w-full" />
              </div>
              <Skeleton className="hidden h-5 w-9 rounded-full min-[720px]:block" />
              <Skeleton className="h-8 w-8 justify-self-end rounded-md" />
            </div>
          ))}
        </div>
      ))}
    </div>
  )
}

export default MenuDetailSkeleton
