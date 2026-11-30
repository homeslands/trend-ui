import { SyntheticEvent, useId, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { ProductImage } from '@/assets/images'
import { publicFileURL } from '@/constants'
import { IMenu, IProduct } from '@/types'
import { formatCurrency } from '@/utils'

interface ICloneMenuItemsPreviewProps {
  menu: IMenu
  /** 'sm': ảnh nhỏ (30px) cho bước Xác nhận */
  size?: 'default' | 'sm'
}

const MAX_THUMBS = 6
const MAX_NAMES = 3

const getImageSrc = (product: IProduct) =>
  product.image ? `${publicFileURL}/${product.image}` : ProductImage

// Ảnh hỏng → về ảnh mặc định (chỉ một lần để không lặp vô hạn)
const handleImageError = (e: SyntheticEvent<HTMLImageElement>) => {
  const img = e.currentTarget
  if (img.dataset.fallback) return
  img.dataset.fallback = 'true'
  img.src = ProductImage
}

const getMinPrice = (product: IProduct) => {
  const prices = (product.variants ?? [])
    .map((v) => v?.price)
    .filter((p): p is number => typeof p === 'number')
  return prices.length > 0 ? Math.min(...prices) : null
}

/** Xem trước món của thực đơn nguồn: ảnh, tên vài món đầu, danh sách đầy đủ kèm giá. */
export function CloneMenuItemsPreview({
  menu,
  size = 'default',
}: ICloneMenuItemsPreviewProps) {
  const { t } = useTranslation(['menu'])
  const [expanded, setExpanded] = useState(false)
  const listId = useId()
  const thumbSize = size === 'sm' ? 'h-[30px] w-[30px]' : 'h-10 w-10'

  // `product` có thể null khi món đã bị xoá
  const products = useMemo(
    () =>
      (menu.menuItems ?? [])
        .map((item) => item?.product)
        .filter((p): p is IProduct => !!p),
    [menu.menuItems],
  )

  if (products.length === 0) {
    return (
      <p className="text-[13px] text-muted-foreground">
        {t('menu.cloneItemsPreviewEmpty')}
      </p>
    )
  }

  const extra = products.length - MAX_THUMBS
  const names =
    products
      .slice(0, MAX_NAMES)
      .map((p) => p.name)
      .join(', ') + (products.length > MAX_NAMES ? '…' : '')

  return (
    <div className="flex min-w-0 flex-col gap-2">
      <div className="flex flex-wrap items-center gap-1.5">
        {products.slice(0, MAX_THUMBS).map((product, i) => (
          <img
            key={`${product.slug}-${i}`}
            src={getImageSrc(product)}
            alt={product.name}
            title={product.name}
            loading="lazy"
            onError={handleImageError}
            className={`${thumbSize} shrink-0 rounded-md border bg-muted object-cover`}
          />
        ))}
        {extra > 0 && (
          <span
            title={t('menu.cloneItemsPreviewMore', { count: extra })}
            className={`flex ${thumbSize.split(' ')[0]} shrink-0 items-center rounded-md bg-muted px-2 text-xs font-medium tabular-nums text-muted-foreground`}
          >
            +{extra}
          </span>
        )}
      </div>
      <p className="line-clamp-2 break-words text-[13px] text-muted-foreground">
        {names}
      </p>
      <button
        type="button"
        aria-expanded={expanded}
        aria-controls={listId}
        onClick={() => setExpanded((v) => !v)}
        className="self-start rounded-sm text-[13px] font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
        {expanded
          ? t('menu.cloneItemsPreviewCollapse')
          : t('menu.cloneItemsPreviewShowAll', { count: products.length })}
      </button>
      {expanded && (
        <ul
          id={listId}
          className="grid grid-cols-1 gap-x-6 gap-y-1 border-t pt-2 sm:grid-cols-2"
        >
          {products.map((product, i) => {
            const price = getMinPrice(product)
            return (
              <li
                key={`${product.slug}-${i}`}
                className="flex min-w-0 items-baseline justify-between gap-2 py-0.5 text-[13px]"
              >
                <span className="min-w-0 truncate" title={product.name}>
                  {product.name}
                </span>
                {price !== null && (
                  <span className="shrink-0 whitespace-nowrap tabular-nums text-muted-foreground">
                    {formatCurrency(price)}
                  </span>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
