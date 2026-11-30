import type { ReactNode } from 'react'
import { NavLink } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Minus, Plus } from 'lucide-react'

import { IMenuItem } from '@/types'
import { publicFileURL, ROUTE } from '@/constants'
import { Button } from '@/components/ui'
import { ProductImage } from '@/assets/images'
import { cn } from '@/lib/utils'
import { formatCurrency, getMenuItemPriceInfo, isMenuItemAvailable } from '@/utils'
import { getRemainingStock, useMenuCart, useMenuCartTarget } from '../hooks/use-menu-cart'

interface IClientMenuItemProps {
  item: IMenuItem
  /** Món nhiều size: mở bảng chọn size / ghi chú (một bảng dùng chung cho cả trang) */
  onChooseOptions: (item: IMenuItem) => void
}

/**
 * Thẻ món: điện thoại là một hàng (ảnh trái, nội dung phải), từ sm trở lên là thẻ dọc.
 * Món 1 size: bấm "+" thêm luôn, sau đó đổi thành bộ tăng / giảm.
 * Món nhiều size: "+" mở bảng chọn size; số ly đã chọn hiện ở góc nút.
 */
export function ClientMenuItem({ item, onChooseOptions }: IClientMenuItemProps) {
  const { t } = useTranslation('menu')
  const { quantityOf, findPlainLine, addItem, setLineQuantity } = useMenuCart()
  // Đang sửa đơn: không dẫn sang trang chi tiết món (trang đó thêm vào giỏ tạo đơn, không vào đơn đang sửa)
  const linkToDetail = useMenuCartTarget() === 'ordering'

  const product = item.product
  const variants = product.variants ?? []
  const priceInfo = getMenuItemPriceInfo(item)
  const available = isMenuItemAvailable(item)
  const canOrder = available && variants.length > 0
  const singleVariant = variants.length === 1 ? variants[0] : null

  const totalQuantity = quantityOf(product.slug)
  const plainLine = singleVariant ? findPlainLine(product.slug, singleVariant.slug) : undefined
  const reachedStockLimit = getRemainingStock(item, totalQuantity) <= 0
  const showStock = available && product.isLimit && (item.currentStock ?? 0) > 0
  const promotionPercent = priceInfo?.promotionPercent ?? 0
  const showPromotion = available && promotionPercent > 0

  const imageSrc = product.image ? `${publicFileURL}/${product.image}` : ProductImage
  const detailUrl = `${ROUTE.CLIENT_MENU_ITEM}?slug=${item.slug}`

  const handleAdd = () => {
    if (!canOrder || reachedStockLimit) return
    if (singleVariant) {
      addItem(item, singleVariant)
      return
    }
    onChooseOptions(item)
  }

  const priceLabel = priceInfo
    ? priceInfo.hasMultiplePrices
      ? t('menu.priceFrom', { price: formatCurrency(priceInfo.finalMin) })
      : formatCurrency(priceInfo.finalMin)
    : t('menu.contactForPrice')

  return (
    <article
      data-testid="client-menu-item"
      className={cn(
        // Điện thoại: mỗi món một thẻ trắng (hàng ngang); từ sm: thẻ dọc
        'flex gap-3.5 p-3.5 rounded-xl border bg-card',
        'sm:flex-col sm:gap-0 sm:p-0 sm:overflow-hidden',
        !available && 'opacity-60',
      )}
    >
      <ImageWrapper
        to={linkToDetail ? detailUrl : undefined}
        className="block overflow-hidden relative w-24 h-24 rounded-xl shrink-0 bg-muted sm:w-full sm:h-40 sm:rounded-none"
      >
        <img src={imageSrc} alt="" loading="lazy" className="object-cover w-full h-full" />
        {showPromotion && (
          <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 text-[0.7rem] font-bold text-white rounded-md sm:top-2.5 sm:left-2.5 sm:px-2 sm:text-xs bg-primary">
            -{promotionPercent}%
          </span>
        )}
        {showStock && (
          <span className="hidden absolute bottom-2.5 left-2.5 px-2.5 py-0.5 text-xs font-semibold rounded-full sm:inline-block bg-background text-primary">
            {t('menu.stockLeft', { count: item.currentStock })}
          </span>
        )}
        {!available && (
          <span className="absolute inset-x-0 bottom-1.5 mx-auto px-2 py-0.5 w-fit text-[0.7rem] font-semibold rounded-full sm:bottom-auto sm:top-1/2 sm:px-3 sm:py-1 sm:text-sm sm:-translate-y-1/2 bg-foreground/85 text-background">
            {t('menu.outOfStock')}
          </span>
        )}
      </ImageWrapper>

      <div className="flex flex-col flex-1 gap-1 min-w-0 sm:gap-0.5 sm:p-3">
        <h3 className="text-[0.95rem] font-semibold leading-snug line-clamp-2 sm:line-clamp-1">
          {linkToDetail ? (
            <NavLink to={detailUrl} className="hover:text-primary">
              {product.name}
            </NavLink>
          ) : (
            product.name
          )}
        </h3>
        {product.description && (
          <p className="text-[0.8rem] truncate text-muted-foreground">{product.description}</p>
        )}
        {showStock && (
          <span className="text-xs font-semibold sm:hidden text-primary">
            {t('menu.stockLeft', { count: item.currentStock })}
          </span>
        )}

        <div className="flex gap-2 justify-between items-center pt-1 mt-auto min-h-11 sm:pt-2">
          {available ? (
            <div className="flex flex-col leading-tight">
              {showPromotion && (
                <span className="text-xs line-through text-muted-foreground">
                  {formatCurrency(priceInfo?.originalMin ?? 0)}
                </span>
              )}
              <span className="text-[0.95rem] font-bold sm:text-base text-primary">{priceLabel}</span>
            </div>
          ) : (
            <span className="text-sm text-muted-foreground">{t('menu.outOfStock')}</span>
          )}

          {canOrder && plainLine ? (
            <div className="flex gap-1 items-center">
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label={t('menu.removeOneAria', { name: product.name })}
                onClick={() => setLineQuantity(plainLine.id, plainLine.quantity - 1)}
                className="w-11 h-11 rounded-full sm:w-9 sm:h-9 border-primary text-primary bg-primary/10 hover:bg-primary/20 hover:text-primary"
              >
                <Minus className="w-4 h-4" />
              </Button>
              <span className="min-w-5 text-center text-sm font-bold" aria-live="polite">
                {plainLine.quantity}
              </span>
              <Button
                type="button"
                size="icon"
                aria-label={t('menu.addOneAria', { name: product.name })}
                disabled={reachedStockLimit}
                onClick={() => setLineQuantity(plainLine.id, plainLine.quantity + 1)}
                className="w-11 h-11 text-white rounded-full sm:w-9 sm:h-9"
              >
                <Plus className="w-4 h-4" />
              </Button>
            </div>
          ) : canOrder ? (
            <Button
              type="button"
              size="icon"
              aria-label={
                singleVariant
                  ? t('menu.addItemAria', { name: product.name })
                  : t('menu.chooseOptionsFor', { name: product.name })
              }
              disabled={reachedStockLimit}
              onClick={handleAdd}
              className="relative w-11 h-11 text-white rounded-full shrink-0 sm:w-10 sm:h-10 [&_svg]:size-5"
            >
              <Plus />
              {!singleVariant && totalQuantity > 0 && (
                <span className="flex absolute -top-1 -right-1 justify-center items-center px-1 h-5 text-[0.7rem] font-bold rounded-full border-2 min-w-5 border-background bg-foreground text-background">
                  {totalQuantity}
                </span>
              )}
            </Button>
          ) : null}
        </div>
      </div>
    </article>
  )
}

// Ảnh món: là link sang trang chi tiết khi có `to`, ngược lại chỉ là khung ảnh
function ImageWrapper({ to, className, children }: { to?: string; className: string; children: ReactNode }) {
  if (!to) return <div className={className}>{children}</div>
  return (
    <NavLink to={to} tabIndex={-1} aria-hidden="true" className={className}>
      {children}
    </NavLink>
  )
}
