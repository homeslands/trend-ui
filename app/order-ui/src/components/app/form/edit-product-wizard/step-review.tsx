import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { useQueryClient } from '@tanstack/react-query'
import { Info } from 'lucide-react'

import { cn } from '@/lib/utils'
import type { ICatalog, IProduct } from '@/types'
import { getWizardFileKey } from '@/utils/create-product-wizard'
import {
  countImagesAfterSave,
  getEffectiveMainIndex,
  getImageChanges,
  type EditProductInfoChange,
  type IEditProductImagesDraft,
} from '@/utils/edit-product-wizard'
import FilePreviewImage from '../create-product-wizard/file-preview'
import { EditButton } from '../create-product-wizard/step-review'
import { ProductFileImage } from './step-images'

const FIELD_LABELS: Record<EditProductInfoChange['field'], string> = {
  name: 'product.wizardName',
  catalog: 'product.wizardCatalog',
  description: 'product.wizardDescription',
  defaultQuantity: 'product.editDefaultQuantity',
  isLimit: 'product.wizardIsLimit',
  isTopSell: 'product.wizardIsTopSell',
  isNew: 'product.wizardIsNew',
  isCombo: 'product.wizardIsCombo',
  isGift: 'product.wizardIsGift',
  isCustomPrice: 'product.wizardIsCustomPrice',
}

interface IReviewRowProps {
  title: string
  onEdit: () => void
  children: React.ReactNode
}

// Một dòng của khung xem lại: nhãn | nội dung | nút Sửa (màn hẹp: nhãn + Sửa ở trên, nội dung xuống dưới)
function ReviewRow({ title, onEdit, children }: IReviewRowProps) {
  const headingId = useId()
  return (
    <section
      aria-labelledby={headingId}
      className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3.5 gap-y-1.5 p-4 sm:grid-cols-[96px_minmax(0,1fr)_auto]"
    >
      <h3
        id={headingId}
        className="col-start-1 row-start-1 text-sm text-muted-foreground"
      >
        {title}
      </h3>
      <div className="col-span-2 col-start-1 row-start-2 flex min-w-0 flex-col gap-2 sm:col-span-1 sm:col-start-2 sm:row-start-1">
        {children}
      </div>
      <EditButton
        label={title}
        onClick={onEdit}
        className="col-start-2 row-start-1 -mr-2 -mt-1 sm:col-start-3"
      />
    </section>
  )
}

interface IEditProductStepReviewProps {
  product: IProduct
  infoChanges: EditProductInfoChange[]
  draft: IEditProductImagesDraft
  onEdit: (step: 'info' | 'images') => void
  // false: vai trò chỉ được sửa ảnh → không có dòng Thông tin
  showInfo?: boolean
}

export default function EditProductStepReview({
  product,
  infoChanges,
  draft,
  onEdit,
  showInfo = true,
}: IEditProductStepReviewProps) {
  const { t } = useTranslation(['product'])
  const queryClient = useQueryClient()
  const catalogs =
    queryClient.getQueryData<{ result: ICatalog[] }>(['catalogs'])?.result ?? []

  const catalogName = (slug: string) =>
    slug === product.catalog?.slug
      ? product.catalog.name
      : (catalogs.find((c) => c.slug === slug)?.name ?? slug)

  const format = (
    field: EditProductInfoChange['field'],
    value: EditProductInfoChange['to'],
  ): string => {
    if (typeof value === 'boolean')
      return value ? t('product.editReviewOn') : t('product.editReviewOff')
    if (value === null || value === '') return t('product.editReviewEmptyValue')
    if (field === 'catalog') return catalogName(String(value))
    return String(value)
  }

  const imageChanges = getImageChanges(product, draft)
  const imageLines = [
    imageChanges.replaceMain && t('product.editReviewReplaceMain'),
    imageChanges.add > 0 &&
      t('product.editReviewAddImages', { count: imageChanges.add }),
    imageChanges.remove > 0 &&
      t('product.editReviewRemoveImages', { count: imageChanges.remove }),
  ].filter(Boolean)
  const noChanges = infoChanges.length === 0 && imageLines.length === 0

  // Bộ ảnh sau khi lưu: đại diện → ảnh mới còn lại → ảnh phụ không bị xoá
  const mainIndex = getEffectiveMainIndex(product, draft)
  const thumbs: { key: string | number; node: React.ReactNode }[] = []
  const thumbClass = 'h-12 w-12 rounded-md'
  if (mainIndex !== null && draft.added[mainIndex]) {
    const file = draft.added[mainIndex]
    thumbs.push({
      key: getWizardFileKey(file),
      node: <FilePreviewImage file={file} className={thumbClass} />,
    })
  } else if (product.image) {
    thumbs.push({
      key: `main:${product.image}`,
      node: <ProductFileImage name={product.image} className={thumbClass} />,
    })
  }
  draft.added.forEach((file, i) => {
    if (i === mainIndex) return
    thumbs.push({
      key: getWizardFileKey(file),
      node: <FilePreviewImage file={file} className={thumbClass} />,
    })
  })
  ;(product.images ?? [])
    .filter((name) => !draft.removed.includes(name))
    .forEach((name) =>
      thumbs.push({
        key: name,
        node: <ProductFileImage name={name} className={thumbClass} />,
      }),
    )

  const infoTitle = t('product.editReviewInfo')
  const imagesTitle = t('product.editReviewImages', {
    count: countImagesAfterSave(product, draft),
  })
  const hasMain = !!product.image || mainIndex !== null

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h3 className="text-base font-semibold">
          {t('product.editReviewTitle')}
        </h3>
        <p className="text-sm text-muted-foreground">
          {t('product.editReviewHint')}
        </p>
      </div>

      {noChanges && (
        <div
          role="note"
          className="flex gap-2.5 rounded-md bg-muted px-3 py-2.5 text-sm"
        >
          <Info
            className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground"
            aria-hidden="true"
          />
          <p className="min-w-0 break-words">
            {t('product.editReviewNoChanges')}
          </p>
        </div>
      )}

      <div className="divide-y overflow-hidden rounded-lg border">
        {showInfo && (
          <ReviewRow title={infoTitle} onEdit={() => onEdit('info')}>
            {infoChanges.length > 0 ? (
              <ul
                aria-label={infoTitle}
                className="flex flex-col gap-1.5 text-sm"
              >
                {infoChanges.map((c) => (
                  <li
                    key={c.field}
                    className="grid grid-cols-1 gap-x-2 sm:grid-cols-[120px_minmax(0,1fr)]"
                  >
                    <span className="text-muted-foreground">
                      {t(FIELD_LABELS[c.field])}
                    </span>
                    <span className="min-w-0 whitespace-pre-line break-words">
                      {c.from !== null && (
                        <>
                          <s className="text-muted-foreground">
                            {format(c.field, c.from)}
                          </s>
                          {' → '}
                        </>
                      )}
                      <span className="font-medium">
                        {format(c.field, c.to)}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">
                {t('product.editReviewUnchanged')}
              </p>
            )}
          </ReviewRow>
        )}

        <ReviewRow title={imagesTitle} onEdit={() => onEdit('images')}>
          {imageLines.length > 0 ? (
            <p className="text-sm">{imageLines.join(' · ')}</p>
          ) : (
            <p className="text-sm text-muted-foreground">
              {t('product.editReviewUnchanged')}
            </p>
          )}
          {thumbs.length > 0 && (
            <ul aria-label={imagesTitle} className="flex flex-wrap gap-2">
              {thumbs.map((th, i) => (
                <li
                  key={th.key}
                  title={
                    i === 0 && hasMain
                      ? t('product.wizardImageMain')
                      : undefined
                  }
                  className={cn(
                    'rounded-md',
                    i === 0 &&
                      hasMain &&
                      'ring-2 ring-primary ring-offset-1 ring-offset-background',
                  )}
                >
                  {th.node}
                </li>
              ))}
            </ul>
          )}
        </ReviewRow>
      </div>
    </div>
  )
}
