import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { SkeletonMenuList } from '@/components/app/skeleton'
import { IGroupedMenuItem, IMenuItem, IProduct } from '@/types'
import { publicFileURL } from '@/constants'
import { Button, useSidebar } from '@/components/ui'
import { ProductImage } from '@/assets/images'
import { formatCurrency } from '@/utils'
import { StaffPromotionTag } from '@/components/app/badge'

interface ISystemMenuGridProps {
  groupedItems: IGroupedMenuItem[]
  isLoading?: boolean
  onAdd: (item: IMenuItem) => void
  // Giỏ / bản nháp chưa sẵn sàng thì khoá nút thêm
  canAdd: boolean
  // Thay nút "Thêm" mặc định (vd. drawer chọn size trên điện thoại ở màn tạo đơn)
  renderAddAction?: (item: IMenuItem) => ReactNode
}

const getPriceRange = (variants: IProduct['variants']) => {
  if (!variants || variants.length === 0) return null

  const prices = variants.map((v) => v.price)
  const minPrice = Math.min(...prices)
  const maxPrice = Math.max(...prices)

  return {
    min: minPrice,
    max: maxPrice,
    isSinglePrice: minPrice === maxPrice,
  }
}

/**
 * Lưới món theo danh mục của màn nhân viên (chỉ phần giao diện). Dùng chung cho màn tạo đơn
 * và màn sửa đơn — mỗi màn tự quyết định thêm món vào đâu (giỏ tạo đơn / bản nháp sửa đơn).
 */
export function SystemMenuGrid({ groupedItems, isLoading, onAdd, canAdd, renderAddAction }: ISystemMenuGridProps) {
  const { t } = useTranslation('menu')
  const { state } = useSidebar()
  const totalItems = groupedItems.reduce((sum, group) => sum + group.items.length, 0)

  if (isLoading) {
    return (
      <div className={`grid grid-cols-2 w-full sm:w-[90%] xl:w-full gap-3 lg:grid-cols-3 xl:grid-cols-4`}>
        {[...Array(8)].map((_, index) => (
          <SkeletonMenuList key={index} />
        ))}
      </div>
    )
  }

  if (totalItems === 0) {
    return <p className="text-center">{t('menu.noData')}</p>
  }

  return (
    <div className={`flex flex-col gap-4 pr-2`}>
      {groupedItems.map((group) => (
        group.items.length > 0 &&
        <div className='flex flex-col mt-4' key={group.catalog.slug}>
          <div className='text-lg font-extrabold uppercase primary-highlight'>{group.catalog.name}</div>
          <div className={`grid gap-2 pb-8 mt-2 w-full ${state === 'collapsed' ? 'grid-cols-3 md:grid-cols-3 gap-2 lg:grid-cols-3 xl:grid-cols-4' : 'grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 pr-0 sm:pr-9 xl:pr-0'}`}>
            {group.items.map((item) => (
              <div
                key={item.slug}
                className="flex flex-col justify-between rounded-xl border min-h-[10rem] xl:min-h-[15rem]"
              >
                {/* Image Section with Discount Tag */}
                <div className="flex flex-col gap-0">
                  <div className='relative'>
                    <img
                      src={item.product.image ? `${publicFileURL}/${item.product.image}` : ProductImage}
                      alt={item.product.image ? item.product.name : 'Product Image'}
                      className="object-cover w-full h-[6rem] xl:h-[8rem] rounded-xl p-1.5"
                    />
                    {item.promotion && item.promotion.value > 0 && (
                      <StaffPromotionTag promotion={item.promotion} />
                    )}
                  </div>
                  <div className='flex flex-col px-2'>
                    <span className="text-sm font-bold xl:text-[18px] truncate line-clamp-1">
                      {item.product.name}
                    </span>
                    <div className="flex gap-1 items-center">
                      <div className="flex flex-col w-full">
                        {item.product.isCustomPrice ? (
                          <span className="text-sm font-bold text-orange-500">
                            {t('menu.customPrice')}
                          </span>
                        ) : item.product.variants.length > 0 ? (
                          <div className="flex flex-col gap-1 justify-start items-start w-full">
                            <div className='flex flex-row gap-1 items-center w-full'>
                              {item?.promotion?.value > 0 ? (
                                <div className='flex flex-col justify-start items-start w-full'>
                                  <span className="text-[0.5rem] xl:text-xs line-through text-muted-foreground/70">
                                    {formatCurrency(getPriceRange(item.product.variants)?.min ?? 0)}
                                  </span>
                                  <span className="text-sm font-bold sm:text-[0.8rem] xl:text-base text-primary">
                                    {formatCurrency((getPriceRange(item.product.variants)?.min ?? 0) * (1 - item?.promotion?.value / 100))}
                                  </span>
                                </div>) : (
                                <span className="text-sm font-bold sm:text-sm text-primary">
                                  {formatCurrency(getPriceRange(item.product.variants)?.min ?? 0)}
                                </span>
                              )}
                            </div>
                            {item?.product?.isLimit && <span className="text-[0.5rem] text-muted-foreground">
                              {t('menu.amount')}
                              {item.currentStock}/{item.defaultStock}
                            </span>}
                          </div>
                        ) : (
                          <span className="text-sm font-bold text-primary">
                            {t('menu.contactForPrice')}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Content Section - More compact */}
                <div className="flex flex-1 flex-col justify-end space-y-1.5 p-2">
                  {!item.isLocked && (item.currentStock > 0 || !item?.product?.isLimit) ? (
                    <div>
                      {renderAddAction ? renderAddAction(item) : (
                        <Button
                          className="flex gap-1 justify-center items-center w-full text-xs text-white rounded-full shadow-none xl:text-sm"
                          onClick={() => onAdd(item)}
                          disabled={!canAdd || (!item.product?.variants || item.product.variants.length === 0)}
                        >
                          {t('menu.addToCart')}
                        </Button>
                      )}
                    </div>
                  ) : (
                    <Button
                      className="flex justify-center items-center py-2 w-full text-sm font-semibold text-white bg-red-500 rounded-full"
                      disabled
                    >
                      {t('menu.outOfStock')}
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}
