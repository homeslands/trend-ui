import { Fragment, type MouseEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { CalendarMinus, CalendarPlus, MoreHorizontal, SquarePen, Trash2, Upload } from 'lucide-react'

import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui'
import {
  DeleteProductDialog,
  EditProductDialog,
  ProductMenusDialog,
} from '@/components/app/dialog'
import { publicFileURL, ROUTE } from '@/constants'
import { useBranchStore, useUserStore } from '@/stores'
import type { IProduct } from '@/types'
import { formatCurrency, getHighlightSegments } from '@/utils'
import {
  canCreateProduct,
  canUpdateProduct,
  canUploadProductImages,
  hasNoPrice,
} from '@/utils/create-product-wizard'

// Cột desktop (md trở lên). Dùng chung với dòng tiêu đề cột của trang danh sách.
export const PRODUCT_LIST_GRID =
  'md:grid-cols-[52px_minmax(0,2.4fr)_minmax(0,1fr)_minmax(0,1.6fr)_minmax(0,1.2fr)_auto]'

const Highlighted = ({ text, query }: { text: string; query: string }) => (
  <>
    {getHighlightSegments(text, query).map((seg, i) =>
      seg.match ? (
        <mark key={i} className="rounded-sm bg-primary/25 text-inherit">
          {seg.text}
        </mark>
      ) : (
        <Fragment key={i}>{seg.text}</Fragment>
      ),
    )}
  </>
)

// Cùng khoá dịch với chip lọc (listFlagIs*) để nhãn ở dòng và ở bộ lọc luôn giống nhau
const TAGS = [
  { flag: 'isLimit', key: 'listFlagIsLimit', cls: 'bg-yellow-500/15 text-yellow-800 dark:text-yellow-400' },
  { flag: 'isTopSell', key: 'listFlagIsTopSell', cls: 'bg-destructive/15 text-destructive' },
  { flag: 'isNew', key: 'listFlagIsNew', cls: 'bg-green-500/15 text-green-700 dark:text-green-400' },
  { flag: 'isCombo', key: 'listFlagIsCombo', cls: 'bg-blue-500/15 text-blue-600 dark:text-blue-400' },
  { flag: 'isGift', key: 'listFlagIsGift', cls: 'bg-purple-500/15 text-purple-600 dark:text-purple-400' },
  { flag: 'isCustomPrice', key: 'listFlagIsCustomPrice', cls: 'bg-orange-500/15 text-orange-700 dark:text-orange-400' },
] as const

const menuButtonClass = 'flex justify-start w-full gap-1 px-2 text-sm'

export function ProductListRow({ product, search }: { product: IProduct; search: string }) {
  const { t } = useTranslation(['product'])
  const { t: tMenu } = useTranslation(['menu'])
  const navigate = useNavigate()
  const { userInfo } = useUserStore()
  const { branch } = useBranchStore()
  const branchSlug = branch?.slug ?? userInfo?.branch?.slug ?? ''
  const roleName = userInfo?.role?.name
  // Khớp quyền BE: sửa thông tin / xoá (Quản lý, Admin, Super Admin) · sửa ảnh (không có Super Admin)
  const canUpdate = canUpdateProduct(roleName)
  const canUpload = canUploadProductImages(roleName)
  const canDelete = canCreateProduct(roleName)

  const detailPath = `${ROUTE.STAFF_PRODUCT_MANAGEMENT}/${product.slug}`
  const catalogName = product.catalog?.name ?? ''
  const variants = [...(product.variants ?? [])].sort((a, b) => a.price - b.price)
  const tags = TAGS.filter((tag) => product[tag.flag])

  const catalogText: string | null = catalogName
    ? catalogName.charAt(0).toUpperCase() + catalogName.slice(1)
    : null

  const handleRowClick = (e: MouseEvent) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return
    if (window.getSelection()?.toString()) return
    navigate(detailPath)
  }

  return (
    <div
      onClick={handleRowClick}
      className={`grid cursor-pointer grid-cols-[52px_minmax(0,1fr)_auto] items-center gap-x-3.5 gap-y-0.5 border-b px-3.5 py-2.5 last:border-b-0 hover:bg-muted ${PRODUCT_LIST_GRID}`}
    >
      <div className="col-start-1 row-span-2 row-start-1 self-start md:row-span-1 md:row-start-auto md:self-center">
        {product.image ? (
          <img
            src={`${publicFileURL}/${product.image}`}
            alt=""
            loading="lazy"
            className="h-[52px] w-[52px] rounded-lg object-cover"
          />
        ) : (
          <div className="flex h-[52px] w-[52px] items-center justify-center rounded-lg border border-dashed bg-muted text-center text-[10px] leading-tight text-muted-foreground">
            {t('product.listNoImage')}
          </div>
        )}
      </div>

      <div className="min-w-0">
        <Link
          to={detailPath}
          className="break-words font-semibold hover:underline"
          onClick={(e) => e.stopPropagation()}
        >
          <Highlighted text={product.name} query={search} />
        </Link>
        {catalogText && (
          <span className="ml-1.5 text-xs text-muted-foreground md:hidden">· {catalogText}</span>
        )}
        {product.description ? (
          <p className="truncate text-xs text-muted-foreground">
            <Highlighted text={product.description} query={search} />
          </p>
        ) : null}
      </div>

      <div className="hidden min-w-0 text-sm md:block">{catalogText}</div>

      {/* Màn hẹp: giá chiếm cả cột 2–3 ở hàng 2 (thao tác chỉ ở hàng 1) */}
      <div className="col-span-2 col-start-2 row-start-2 min-w-0 md:col-span-1 md:col-start-auto md:row-start-auto">
        {hasNoPrice(product) ? (
          <span className="inline-block rounded-md border border-destructive px-2 py-0.5 text-xs font-medium text-destructive">
            {t('product.noPrice')}
          </span>
        ) : (
          <div className="flex flex-wrap gap-x-2.5 gap-y-1 text-[13px] tabular-nums">
            {variants.map((v) => (
              <span key={v.slug}>
                {v.size?.name} {formatCurrency(v.price)}
              </span>
            ))}
          </div>
        )}
      </div>

      <div className="hidden min-w-0 flex-wrap gap-1 md:flex">
        {tags.length === 0 ? (
          <span className="text-muted-foreground">—</span>
        ) : (
          tags.map((tag) => (
            <span
              key={tag.flag}
              className={`whitespace-nowrap rounded-[5px] px-1.5 py-px text-[11.5px] font-medium ${tag.cls}`}
            >
              {t(`product.${tag.key}`)}
            </span>
          ))
        )}
      </div>

      {/* Dialog / menu mở từ đây là con theo cây React → chặn sự kiện nổi bọt lên dòng */}
      <div
        className="col-start-3 row-start-1 flex items-center gap-1 self-start md:col-start-auto md:row-start-auto md:self-center"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.stopPropagation()}
      >
        {/* Không được sửa thông tin nhưng được sửa ảnh → nút chính là "Sửa ảnh" */}
        {canUpdate ? (
          <EditProductDialog
            product={product}
            initialStep="info"
            trigger={
              <Button
                variant="outline"
                size="sm"
                aria-label={t('product.listEdit')}
                className="h-8 w-8 gap-1 p-0 md:w-auto md:px-3"
              >
                <SquarePen className="icon" />
                <span className="hidden md:inline">{t('product.listEdit')}</span>
              </Button>
            }
          />
        ) : canUpload ? (
          <EditProductDialog
            product={product}
            initialStep="images"
            trigger={
              <Button
                variant="outline"
                size="sm"
                aria-label={t('product.listEditImages')}
                className="h-8 w-8 gap-1 p-0 md:w-auto md:px-3"
              >
                <Upload className="icon" />
                <span className="hidden md:inline">{t('product.listEditImages')}</span>
              </Button>
            }
          />
        ) : null}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" className="h-8 w-8 p-0" aria-label={t('product.listMoreActions')}>
              <MoreHorizontal className="h-4 w-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <div onClick={(e) => e.stopPropagation()}>
              {canUpdate && canUpload && (
                <EditProductDialog
                  product={product}
                  initialStep="images"
                  trigger={
                    <Button variant="ghost" className={menuButtonClass}>
                      <Upload className="icon" />
                      {t('product.listEditImages')}
                    </Button>
                  }
                />
              )}
              <ProductMenusDialog
                product={product}
                mode="add"
                branchSlug={branchSlug}
                trigger={
                  <Button variant="ghost" className={menuButtonClass}>
                    <CalendarPlus className="icon" />
                    {tMenu('menu.productMenusAddAction')}
                  </Button>
                }
              />
              <ProductMenusDialog
                product={product}
                mode="remove"
                branchSlug={branchSlug}
                trigger={
                  <Button variant="ghost" className={menuButtonClass}>
                    <CalendarMinus className="icon" />
                    {tMenu('menu.productMenusRemoveAction')}
                  </Button>
                }
              />
              {canDelete && (
                <>
                  <DropdownMenuSeparator />
                  <DeleteProductDialog
                    product={product}
                    trigger={
                      <Button
                        variant="ghost"
                        className={`${menuButtonClass} text-destructive hover:text-destructive`}
                      >
                        <Trash2 className="icon" />
                        {t('product.delete')}
                      </Button>
                    }
                  />
                </>
              )}
            </div>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>
  )
}

export default ProductListRow
