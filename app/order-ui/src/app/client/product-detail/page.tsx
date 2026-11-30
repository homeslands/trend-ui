import { useState } from 'react'
import { NavLink, useNavigate, useSearchParams } from 'react-router-dom'
import { Helmet } from 'react-helmet'
import { useTranslation } from 'react-i18next'
import { ChevronRight, ShoppingBag, TicketPercent } from 'lucide-react'

import { Button } from '@/components/ui'
import { ProductImage } from '@/assets/images'
import { ProductDetailSkeleton } from '@/components/app/skeleton'
import { useSpecificMenuItem } from '@/hooks'
import { publicFileURL, ROUTE } from '@/constants'
import { cn } from '@/lib/utils'
import { IMenuItem } from '@/types'
import { formatCurrency, isMenuItemAvailable, upperFirst } from '@/utils'
import { MenuItemOptionFields } from '@/app/client/menu/components/menu-item-option-fields'
import { useEnsureOrderingPhase } from '@/app/client/menu/hooks/use-menu-cart'
import { useMenuItemOptions } from '@/app/client/menu/hooks/use-menu-item-options'
import { RelatedMenuItems } from './components'

export default function ProductDetailPage() {
  const { t } = useTranslation('menu')
  const { t: tHelmet } = useTranslation('helmet')
  const [searchParams] = useSearchParams()
  const slug = searchParams.get('slug') ?? ''

  const { data, isLoading } = useSpecificMenuItem(slug)
  useEnsureOrderingPhase()

  const item = data?.result

  return (
    <div className="container pt-4 pb-28 sm:pt-6 md:pb-12">
      <Helmet>
        <meta charSet="utf-8" />
        <title>{tHelmet('helmet.productDetail.title')}</title>
        <meta name="description" content={tHelmet('helmet.productDetail.title')} />
      </Helmet>

      {isLoading ? (
        <ProductDetailSkeleton />
      ) : item ? (
        // key theo món: bấm sang món cùng loại thì size / ghi chú / số lượng làm mới
        <ProductDetailContent key={item.slug} item={item} />
      ) : (
        <p className="py-16 text-center text-muted-foreground">{t('menu.noData')}</p>
      )}
    </div>
  )
}

function ProductDetailContent({ item }: { item: IMenuItem }) {
  const { t } = useTranslation('menu')
  const { t: tProduct } = useTranslation('product')
  const navigate = useNavigate()
  const options = useMenuItemOptions(item)
  const product = item.product

  const images = [product.image, ...(product.images ?? [])].filter((image): image is string => !!image)
  const [imageIndex, setImageIndex] = useState(0)
  const mainImage = images[imageIndex] ? `${publicFileURL}/${images[imageIndex]}` : ProductImage

  const canOrder = isMenuItemAvailable(item) && options.variants.length > 0
  const originalUnit = options.selectedVariant?.price ?? 0
  const showStock = canOrder && product.isLimit && (item.currentStock ?? 0) > 0

  const handleAddToCart = () => {
    options.addToCart()
  }

  const handleBuyNow = () => {
    if (options.addToCart()) navigate(ROUTE.CLIENT_CART)
  }

  const addLabel = canOrder
    ? t('menu.addToCartWithTotal', { total: formatCurrency(options.total) })
    : t('menu.outOfStock')

  return (
    <div className="flex flex-col gap-8 sm:gap-10">
      <nav aria-label={tProduct('product.breadcrumbLabel')} className="hidden gap-1.5 items-center text-sm sm:flex text-muted-foreground">
        <NavLink to={ROUTE.CLIENT_MENU} className="hover:text-primary">{t('menu.menu')}</NavLink>
        <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
        {product.catalog?.name && (
          <>
            <span>{upperFirst(product.catalog.name)}</span>
            <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
          </>
        )}
        <span className="truncate text-foreground">{product.name}</span>
      </nav>

      <div className="flex flex-col gap-6 md:flex-row md:gap-10">
        {/* Ảnh: vuông, bo góc; không có ảnh hoặc ảnh lỗi thì dùng ảnh mặc định; 1 ảnh thì không có dải ảnh nhỏ */}
        <div className="flex flex-col gap-2.5 w-full md:max-w-[30rem] md:shrink-0 md:w-5/12">
          <div className="overflow-hidden relative w-full rounded-2xl aspect-square bg-muted">
            <img
              src={mainImage}
              alt={product.name}
              onError={(e) => {
                e.currentTarget.onerror = null
                e.currentTarget.src = ProductImage
              }}
              className="object-cover w-full h-full"
            />
            {canOrder && options.promotionPercent > 0 && (
              <span className="absolute top-3 left-3 px-2.5 py-1 text-sm font-bold text-white rounded-lg bg-primary">
                -{options.promotionPercent}%
              </span>
            )}
          </div>
          {images.length > 1 && (
            <div className="flex overflow-x-auto gap-2">
              {images.map((image, index) => (
                <button
                  key={`${image}-${index}`}
                  type="button"
                  aria-label={tProduct('product.imageNumber', { n: index + 1 })}
                  aria-pressed={index === imageIndex}
                  onClick={() => setImageIndex(index)}
                  className={cn(
                    'overflow-hidden w-[4.5rem] h-[4.5rem] rounded-xl border-2 shrink-0 bg-muted',
                    index === imageIndex ? 'border-primary' : 'border-transparent',
                  )}
                >
                  <img src={`${publicFileURL}/${image}`} alt="" loading="lazy" className="object-cover w-full h-full" />
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex flex-col flex-1 gap-6 min-w-0">
          <div className="flex flex-col gap-1.5">
            <h1 className="text-2xl font-bold leading-tight sm:text-3xl">{product.name}</h1>
            {product.description && <p className="text-[0.95rem] text-muted-foreground">{product.description}</p>}
            <div className="flex flex-wrap gap-x-2.5 gap-y-1 items-baseline mt-1.5">
              {options.variants.length > 0 ? (
                <>
                  <span className="text-2xl font-bold text-primary">{formatCurrency(options.unitPrice)}</span>
                  {options.promotionPercent > 0 && (
                    <span className="text-[0.95rem] line-through text-muted-foreground">
                      {formatCurrency(originalUnit)}
                    </span>
                  )}
                </>
              ) : (
                <span className="text-xl font-semibold text-primary">{t('menu.contactForPrice')}</span>
              )}
              {showStock && (
                <span className="px-2.5 py-0.5 text-sm font-semibold rounded-full bg-primary/10 text-primary">
                  {tProduct('product.stockLeftToday', { count: item.currentStock })}
                </span>
              )}
              {!canOrder && (
                <span className="px-2.5 py-0.5 text-sm font-semibold rounded-full bg-muted text-muted-foreground">
                  {t('menu.outOfStock')}
                </span>
              )}
            </div>
          </div>

          {item.promotion?.description && (
            <div className="flex gap-2.5 items-start px-3.5 py-3 text-sm rounded-xl border border-primary/30 bg-primary/5">
              <TicketPercent className="mt-0.5 w-4 h-4 shrink-0 text-primary" aria-hidden="true" />
              <span>
                <b>{tProduct('product.specialOffer')}:</b> {item.promotion.description}
              </span>
            </div>
          )}

          {canOrder && (
            <MenuItemOptionFields options={options} idPrefix={`product-${item.slug}`} hideSingleSize size="lg" />
          )}

          {/* Điện thoại: dính đáy màn hình (trang chi tiết không có thanh điều hướng dưới); từ md nằm ngay dưới phần chọn */}
          <div className="flex fixed inset-x-0 bottom-0 z-20 gap-2.5 px-3 pt-2.5 border-t shadow-[0_-6px_16px_rgba(0,0,0,0.06)] pb-[calc(0.75rem+env(safe-area-inset-bottom))] bg-background md:static md:z-auto md:p-0 md:max-w-lg md:bg-transparent md:border-0 md:shadow-none">
            <Button
              type="button"
              variant="outline"
              onClick={handleBuyNow}
              disabled={!options.canAdd || !canOrder}
              className="px-5 h-12 text-base font-semibold rounded-xl md:order-2 md:flex-1 md:rounded-full"
            >
              {t('menu.buyNow')}
            </Button>
            <Button
              type="button"
              onClick={handleAddToCart}
              disabled={!options.canAdd || !canOrder}
              className="flex-1 gap-2 h-12 text-base font-bold text-white rounded-xl md:order-1 md:flex-[2] md:rounded-full"
            >
              <ShoppingBag className="hidden w-5 h-5 sm:block" aria-hidden="true" />
              {addLabel}
            </Button>
          </div>
        </div>
      </div>

      {product.catalog?.slug && (
        <section aria-labelledby="related-title" className="flex flex-col gap-3 sm:gap-4">
          <div className="flex gap-3 justify-between items-baseline">
            <h2 id="related-title" className="text-lg font-bold sm:text-xl">
              {tProduct('product.sameCategoryProducts')}
            </h2>
            <NavLink to={ROUTE.CLIENT_MENU} className="flex gap-0.5 items-center text-sm font-semibold text-primary">
              {tProduct('product.viewMenu')}
              <ChevronRight className="w-4 h-4" aria-hidden="true" />
            </NavLink>
          </div>
          <RelatedMenuItems currentSlug={item.slug} catalogSlug={product.catalog.slug} />
        </section>
      )}
    </div>
  )
}
