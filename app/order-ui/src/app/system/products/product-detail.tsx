import { Link, useNavigate, useParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Helmet } from 'react-helmet'
import { isAxiosError } from 'axios'
import {
  CalendarMinus,
  CalendarPlus,
  Loader2,
  SquareMenu,
  SquarePen,
  Trash2,
  Upload,
} from 'lucide-react'
import { useEffect, useState } from 'react'

import { Button, DataTable } from '@/components/ui'
import { useProductBySlug } from '@/hooks'
import { publicFileURL } from '@/constants'
import { ProductImageCarousel, ProductRating } from '.'
import { useProductVariantColumns } from './DataTable/columns'
import { ProductVariantActionOptions } from './DataTable/actions'
import { ProductDetailSkeleton } from '@/components/app/skeleton'
import {
  DeleteProductDialog,
  EditProductDialog,
  ProductMenusDialog,
} from '@/components/app/dialog'
import { useBranchStore, useUserStore } from '@/stores'
import {ProductImage} from '@/assets/images'
import { getProductListPath } from '@/utils'
import {
  canCreateProduct,
  canUpdateProduct,
  canUploadProductImages,
} from '@/utils/create-product-wizard'

const headerButtonClass = 'flex justify-start w-fit gap-1 px-2 text-sm'

// Lỗi tải (mất mạng / timeout / 5xx) — khác với món không tồn tại (BE trả 4xx, vd. 400 PRODUCT_NOT_FOUND)
const isLoadFailure = (error: unknown): boolean => {
  if (!error) return false
  if (!isAxiosError(error)) return true
  const status = error.response?.status
  return status === undefined || status === 408 || status === 429 || status >= 500
}

export default function ProductManagementPage() {
  const { t } = useTranslation(['product'])
  const { t: tHelmet } = useTranslation('helmet')
  const { t: tMenu } = useTranslation(['menu'])
  const { branch } = useBranchStore()
  const { userInfo } = useUserStore()
  // Chi nhánh đang chọn (thực đơn để thêm / gỡ món)
  const branchSlug = branch?.slug ?? userInfo?.branch?.slug ?? ''
  const navigate = useNavigate()
  // Khớp quyền BE: sửa thông tin / xoá (Quản lý, Admin, Super Admin) · sửa ảnh (không có Super Admin)
  const roleName = userInfo?.role?.name
  const canUpdate = canUpdateProduct(roleName)
  const canUpload = canUploadProductImages(roleName)
  const canDelete = canCreateProduct(roleName)
  const { slug } = useParams()
  const {
    data: product,
    isLoading,
    error,
    isFetching,
    refetch,
  } = useProductBySlug(slug as string)
  const productDetailColumns = useProductVariantColumns()
  const [selectedImage, setSelectedImage] = useState<string | null>(null)

  const productDetail = product?.result
  useEffect(() => {
    if (productDetail?.image) {
      setSelectedImage(productDetail.image)
    } else {
      setSelectedImage(null)
    }
  }, [productDetail?.image])

  if (isLoading) {
    return <ProductDetailSkeleton />
  }

  // Tải lỗi (mạng / máy chủ): cho thử lại, không báo nhầm là không có món
  if (!productDetail && isLoadFailure(error)) {
    return (
      <div className="flex flex-col items-start gap-3 py-8">
        <p className="text-sm text-muted-foreground">
          {t('product.detailLoadError')}
        </p>
        <Button
          variant="outline"
          disabled={isFetching}
          onClick={() => void refetch()}
        >
          {isFetching && (
            <Loader2 className="animate-spin motion-reduce:animate-none" />
          )}
          {t('product.listRetry')}
        </Button>
      </div>
    )
  }

  // Tải xong mà không có món (sai đường dẫn / món đã bị xoá)
  if (!productDetail) {
    return (
      <div className="flex flex-col items-start gap-3 py-8">
        <p className="text-sm text-muted-foreground">
          {t('product.detailNotFound')}
        </p>
        <Button variant="outline" asChild>
          <Link to={getProductListPath()}>{t('product.detailBackToList')}</Link>
        </Button>
      </div>
    )
  }

  return (
    <div className="grid grid-cols-1 gap-2 h-full">
      <Helmet>
        <meta charSet='utf-8' />
        <title>
          {tHelmet('helmet.productDetail.title')}
        </title>
        <meta name='description' content={tHelmet('helmet.productDetail.description')} />
      </Helmet>
      <span className="flex gap-1 items-center text-lg">
        <SquareMenu />
        {t('product.title')}
      </span>
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-4 pb-8 w-full border-b lg:flex-row lg:gap-6">
          <div className="flex flex-col gap-2 w-full lg:w-1/2">
            <img
              src={selectedImage ? `${publicFileURL}/${selectedImage}` : ProductImage}
              alt={productDetail.name}
              className="object-cover w-full h-[15rem] sm:h-[20rem] transition-opacity duration-300 ease-in-out rounded-xl border"
            />
            <div className='flex justify-center items-center'>
              <ProductImageCarousel
                images={[productDetail.image, ...(productDetail.images || [])]}
                onImageClick={setSelectedImage}
              />
            </div>
          </div>
          <div className="flex flex-col gap-3 w-full lg:w-1/2 lg:gap-4">
            <div className='flex flex-col gap-2 sm:flex-row sm:justify-between sm:items-center'>
              <h1 className="text-2xl sm:text-3xl font-semibold break-words">
                {productDetail.name}
              </h1>
              <div className="flex min-w-0 flex-wrap gap-2 sm:justify-end">
                {canUpdate && (
                  <EditProductDialog
                    product={productDetail}
                    initialStep="info"
                    trigger={
                      <Button variant="outline" className={headerButtonClass}>
                        <SquarePen className="icon" />
                        {t('product.listEdit')}
                      </Button>
                    }
                  />
                )}
                {canUpload && (
                  <EditProductDialog
                    product={productDetail}
                    initialStep="images"
                    trigger={
                      <Button variant="outline" className={headerButtonClass}>
                        <Upload className="icon" />
                        {t('product.listEditImages')}
                      </Button>
                    }
                  />
                )}
                <ProductMenusDialog
                  product={productDetail}
                  mode="add"
                  branchSlug={branchSlug}
                  trigger={
                    <Button variant="outline" className={headerButtonClass}>
                      <CalendarPlus className="icon" />
                      {tMenu('menu.productMenusAddAction')}
                    </Button>
                  }
                />
                <ProductMenusDialog
                  product={productDetail}
                  mode="remove"
                  branchSlug={branchSlug}
                  trigger={
                    <Button variant="outline" className={headerButtonClass}>
                      <CalendarMinus className="icon" />
                      {tMenu('menu.productMenusRemoveAction')}
                    </Button>
                  }
                />
                {canDelete && (
                  <DeleteProductDialog
                    product={productDetail}
                    // replace: Back không quay lại món vừa xoá
                    onDeleted={() => navigate(getProductListPath(), { replace: true })}
                    trigger={
                      <Button
                        variant="outline"
                        className={`${headerButtonClass} bg-destructive/15 text-destructive hover:bg-destructive/30 hover:text-destructive`}
                      >
                        <Trash2 className="icon" />
                        {t('product.delete')}
                      </Button>
                    }
                  />
                )}
              </div>
            </div>
            <p className="text-sm sm:text-md text-muted-foreground break-words">
              {productDetail.description}
            </p>
            <div className="mt-1">
              <ProductRating rating={productDetail.rating} />
            </div>
          </div>
        </div>
        <span className="text-xl font-semibold">
          {t('product.variant')}
        </span>
        <div className="w-full overflow-x-auto">
          <DataTable
            columns={productDetailColumns}
            data={productDetail.variants || []}
            isLoading={isLoading}
            pages={1}
            onPageChange={() => { }}
            onPageSizeChange={() => { }}
            actionOptions={ProductVariantActionOptions}
          />
        </div>
      </div>
    </div>
  )
}
