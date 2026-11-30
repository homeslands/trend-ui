import { useId } from 'react'
import { useFormContext, useWatch } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { useQueryClient } from '@tanstack/react-query'
import { ImageIcon, Pencil, Store, TriangleAlert } from 'lucide-react'

import { Badge, Button } from '@/components/ui'
import { cn } from '@/lib/utils'
import type { TCreateProductWizardFormValues } from '@/schemas'
import type { ICatalog, ISize } from '@/types'
import { formatCurrency } from '@/utils'
import {
  getWizardFileKey,
  type ICreateProductWizardChefArea,
} from '@/utils/create-product-wizard'
import { ChefAreaNames } from './chef-area-names'
import FilePreviewImage from './file-preview'
import {
  STEP_CHEF_AREA,
  STEP_IMAGES,
  STEP_INFO,
  STEP_PRICE,
} from './wizard-steps'

const FLAG_LABELS: {
  name: keyof TCreateProductWizardFormValues
  labelKey: string
}[] = [
  { name: 'isLimit', labelKey: 'product.wizardIsLimit' },
  { name: 'isTopSell', labelKey: 'product.wizardIsTopSell' },
  { name: 'isNew', labelKey: 'product.wizardIsNew' },
  { name: 'isCombo', labelKey: 'product.wizardIsCombo' },
  { name: 'isGift', labelKey: 'product.wizardIsGift' },
  { name: 'isCustomPrice', labelKey: 'product.wizardIsCustomPrice' },
]

interface IEditButtonProps {
  label: string
  onClick: () => void
  className?: string
}

// Nút "Sửa" nhỏ có icon bút, dùng chung cho mọi phần
export function EditButton({ label, onClick, className }: IEditButtonProps) {
  const { t } = useTranslation(['product'])
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      className={cn(
        'h-7 shrink-0 gap-1 px-1.5 text-xs text-primary hover:text-primary sm:px-2 [&_svg]:size-3.5',
        className,
      )}
      aria-label={t('product.wizardReviewEditAria', { name: label })}
      onClick={onClick}
    >
      <Pencil />
      {/* Màn hình hẹp chỉ còn icon để nhường chỗ cho tên món */}
      <span className="hidden sm:inline">{t('product.wizardReviewEdit')}</span>
    </Button>
  )
}

interface IReviewSectionProps {
  title: string
  onEdit: () => void
  children: React.ReactNode
}

// Một phần trong khung chung: tiêu đề + nút Sửa, ngăn cách bằng đường kẻ (divide-y ở khung)
function ReviewSection({ title, onEdit, children }: IReviewSectionProps) {
  const headingId = useId()
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-2 p-4">
      <div className="flex items-center justify-between gap-2">
        <h3 id={headingId} className="text-sm font-semibold">
          {title}
        </h3>
        <EditButton label={title} onClick={onEdit} className="-mr-2" />
      </div>
      {children}
    </section>
  )
}

interface ICreateProductStepReviewProps {
  images: File[]
  sizes: ISize[]
  onEdit: (step: number) => void
}

export default function CreateProductStepReview({
  images,
  sizes,
  onEdit,
}: ICreateProductStepReviewProps) {
  const { t } = useTranslation(['product'])
  const queryClient = useQueryClient()
  const { control } = useFormContext<TCreateProductWizardFormValues>()
  const values = useWatch({ control })

  const catalogs =
    queryClient.getQueryData<{ result: ICatalog[] }>(['catalogs'])?.result ?? []
  const catalogName =
    catalogs.find((c) => c.slug === values.catalog)?.name ?? values.catalog
  const flags = FLAG_LABELS.filter((f) => values[f.name])
  const sizeName = (slug?: string) =>
    sizes.find((s) => s.slug === slug)?.name ?? slug ?? ''
  const money = (v: unknown) =>
    typeof v === 'number' ? formatCurrency(v) : '—'
  const variants = values.variants ?? []
  const singleSize = variants.length <= 1
  const prices = variants
    .map((v) => v?.price)
    .filter((p): p is number => typeof p === 'number')
  const minPrice = prices.length ? Math.min(...prices) : undefined
  const maxPrice = prices.length ? Math.max(...prices) : undefined
  const description = values.description?.trim()
  const chefAreas = (values.chefAreas ?? []).filter(
    (c): c is ICreateProductWizardChefArea => !!c?.branch && !!c.chefArea,
  )
  const imagesTitle = t('product.wizardReviewImages', { count: images.length })

  return (
    <div className="divide-y overflow-hidden rounded-lg border">
      {/* Xem trước món: ảnh đại diện, tên, danh mục, giá, tùy chọn */}
      <section
        aria-label={t('product.wizardStepInfo')}
        className="flex gap-3 p-4 sm:gap-4"
      >
        <button
          type="button"
          className="relative h-14 w-14 shrink-0 sm:h-[72px] sm:w-[72px] overflow-hidden rounded-md border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          aria-label={t('product.wizardReviewEditAria', { name: imagesTitle })}
          onClick={() => onEdit(STEP_IMAGES)}
        >
          {images[0] ? (
            <FilePreviewImage
              key={getWizardFileKey(images[0])}
              file={images[0]}
              className="h-full w-full"
            />
          ) : (
            <span className="flex h-full w-full flex-col items-center justify-center gap-1 bg-muted text-muted-foreground">
              <ImageIcon className="h-5 w-5" aria-hidden="true" />
              <span className="px-1 text-[10px] leading-tight">
                {t('product.wizardReviewNoImages')}
              </span>
            </span>
          )}
        </button>

        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="break-words text-base font-semibold leading-snug">
                {values.name}
              </p>
              {catalogName && (
                <p className="break-words text-sm text-muted-foreground">
                  {catalogName}
                </p>
              )}
            </div>
            <EditButton
              label={t('product.wizardStepInfo')}
              onClick={() => onEdit(STEP_INFO)}
              className="-mr-2 -mt-1"
            />
          </div>

          <div className="flex flex-wrap items-baseline gap-x-1.5 text-sm tabular-nums">
            {singleSize ? (
              <>
                <span className="font-semibold">{money(variants[0]?.price)}</span>
                {typeof variants[0]?.costPrice === 'number' && (
                  <span className="text-muted-foreground">
                    · {t('product.wizardReviewCost', {
                      value: money(variants[0].costPrice),
                    })}
                  </span>
                )}
                <button
                  type="button"
                  className="ml-1 rounded-sm text-muted-foreground hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  aria-label={t('product.wizardReviewEditAria', {
                    name: t('product.wizardStepPrice'),
                  })}
                  onClick={() => onEdit(STEP_PRICE)}
                >
                  <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </>
            ) : (
              <span className="font-semibold">
                {minPrice === maxPrice
                  ? money(minPrice)
                  : `${money(minPrice)} – ${money(maxPrice)}`}
              </span>
            )}
          </div>

          {flags.length > 0 && (
            <div className="mt-1 flex flex-wrap gap-1">
              {flags.map((f) => (
                <Badge key={f.name} variant="secondary" className="font-normal">
                  {t(f.labelKey)}
                </Badge>
              ))}
            </div>
          )}

          {description && (
            <p className="mt-1 line-clamp-3 whitespace-pre-line break-words text-sm text-muted-foreground">
              {description}
            </p>
          )}
        </div>
      </section>

      {/* Giá: chỉ khi có từ 2 size (1 size đã nằm trong phần xem trước) */}
      {!singleSize && (
        <ReviewSection
          title={t('product.wizardStepPrice')}
          onEdit={() => onEdit(STEP_PRICE)}
        >
          <ul className="flex flex-col gap-1.5 text-sm">
            {variants.map((v, i) => (
              <li
                key={v?.size ?? i}
                className="flex items-baseline justify-between gap-4"
              >
                <span className="min-w-0 break-words text-muted-foreground">
                  {t('product.wizardReviewSize', { name: sizeName(v?.size) })}
                </span>
                <span className="shrink-0 text-right tabular-nums">
                  <span className="font-medium">{money(v?.price)}</span>
                  {typeof v?.costPrice === 'number' && (
                    <span className="text-muted-foreground">
                      {' · '}
                      {t('product.wizardReviewCost', {
                        value: money(v.costPrice),
                      })}
                    </span>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </ReviewSection>
      )}

      {/* Khu bếp: tên chi nhánh + khu bếp dạng nhãn */}
      <ReviewSection
        title={t('product.wizardStepChefArea')}
        onEdit={() => onEdit(STEP_CHEF_AREA)}
      >
        {chefAreas.length ? (
          <ul className="flex flex-col gap-2">
            {chefAreas.map((c) => (
              <ChefAreaNames key={c.branch} value={c}>
                {(names) => (
                  <li className="flex items-start gap-2 text-sm">
                    <Store
                      className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground"
                      aria-hidden="true"
                    />
                    <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="min-w-0 break-words">{names.branch}</span>
                      <Badge
                        variant="outline"
                        className="max-w-full break-words font-medium"
                      >
                        {names.chefArea}
                      </Badge>
                    </span>
                  </li>
                )}
              </ChefAreaNames>
            ))}
          </ul>
        ) : (
          <p className="flex items-start gap-2 text-sm text-primary">
            <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="flex flex-col">
              <span className="font-medium">
                {t('product.wizardReviewNoChefArea')}
              </span>
              <span className="text-muted-foreground">
                {t('product.wizardChefAreaNoneWarning')}
              </span>
            </span>
          </p>
        )}
      </ReviewSection>

      {/* Ảnh: chỉ khi có từ 2 ảnh (ảnh đại diện đã ở phần xem trước) */}
      {images.length > 1 && (
        <ReviewSection title={imagesTitle} onEdit={() => onEdit(STEP_IMAGES)}>
          <ul className="flex flex-wrap gap-2">
            {images.map((file, i) => (
              <li key={getWizardFileKey(file)}>
                <FilePreviewImage
                  file={file}
                  className={cn(
                    'h-12 w-12 rounded-md',
                    i === 0 &&
                      'ring-2 ring-primary ring-offset-1 ring-offset-background',
                  )}
                />
              </li>
            ))}
          </ul>
        </ReviewSection>
      )}
    </div>
  )
}
