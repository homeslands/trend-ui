import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Info, Trash2, X } from 'lucide-react'

import { Badge, Button } from '@/components/ui'
import { ProductImage } from '@/assets/images'
import { publicFileURL } from '@/constants'
import { cn } from '@/lib/utils'
import type { IProduct } from '@/types'
import {
  addWizardImages,
  getWizardFileKey,
  MAX_PRODUCT_IMAGES,
  type IWizardImageRejection,
} from '@/utils/create-product-wizard'
import {
  countImagesAfterSave,
  getEffectiveMainIndex,
  type IEditProductImagesDraft,
} from '@/utils/edit-product-wizard'
import FilePreviewImage from '../create-product-wizard/file-preview'
import ImageDropZone from '../create-product-wizard/image-drop-zone'

interface IProductFileImageProps {
  name: string
  className?: string
}

// Ảnh đã lưu trên server; lỗi tải thì dùng ảnh mặc định
export function ProductFileImage({ name, className }: IProductFileImageProps) {
  const [failed, setFailed] = useState(false)
  return (
    <img
      src={failed ? ProductImage : `${publicFileURL}/${name}`}
      alt={name}
      className={cn('bg-muted object-cover', className)}
      onError={() => setFailed(true)}
    />
  )
}

interface ITileProps {
  image: React.ReactNode
  isMain?: boolean
  isNew?: boolean
  gone?: boolean
  children?: React.ReactNode
}

// Một ô ảnh: cùng khung với lưới ảnh của tạo món, thêm nhãn "Mới" và trạng thái mờ (sẽ xoá / sẽ được thay)
function Tile({ image, isMain, isNew, gone, children }: ITileProps) {
  const { t } = useTranslation(['product'])
  return (
    <li
      className={cn(
        'relative flex flex-col overflow-hidden rounded-md border bg-background',
        isMain && 'border-primary',
      )}
    >
      <div
        className={cn(
          'aspect-square w-full transition-opacity',
          gone && 'opacity-30 grayscale',
        )}
      >
        {image}
      </div>
      {isMain && (
        <Badge className="absolute left-1.5 top-1.5 px-1.5 py-0 text-[11px]">
          {t('product.wizardImageMain')}
        </Badge>
      )}
      {isNew && (
        <Badge className="absolute right-1.5 top-1.5 bg-green-600 px-1.5 py-0 text-[11px] text-white">
          {t('product.editImageNew')}
        </Badge>
      )}
      {/* Luôn có thanh dưới để các ô cùng hàng cao bằng nhau (kể cả khi chỉ xem) */}
      <div className="flex min-h-9 items-center justify-between gap-1 border-t p-1">
        {children || <span />}
      </div>
    </li>
  )
}

function Tag({
  danger,
  children,
}: {
  danger?: boolean
  children?: React.ReactNode
}) {
  return (
    <span
      className={cn(
        'min-w-0 break-words pl-1 text-[11px] leading-tight text-muted-foreground',
        danger && 'text-destructive',
      )}
    >
      {children}
    </span>
  )
}

interface IEditProductStepImagesProps {
  product: IProduct
  draft: IEditProductImagesDraft
  onChange: (draft: IEditProductImagesDraft) => void
  // Tài khoản không được BE cho tải / xoá ảnh (vd. SUPER_ADMIN) → lưới chỉ để xem
  canUpload: boolean
}

export default function EditProductStepImages({
  product,
  draft,
  onChange,
  canUpload,
}: IEditProductStepImagesProps) {
  const { t } = useTranslation(['product'])
  const [rejected, setRejected] = useState<IWizardImageRejection[]>([])

  const total = countImagesAfterSave(product, draft)
  const full = total >= MAX_PRODUCT_IMAGES
  const mainIndex = getEffectiveMainIndex(product, draft)
  const mainReplaced = !!product.image && mainIndex !== null
  const gallery = product.images ?? []

  const addFiles = (files: File[]) => {
    if (!canUpload || files.length === 0) return
    // Kiểm tra loại / dung lượng như tạo món, rồi cắt theo số chỗ còn lại sau khi lưu
    const res = addWizardImages([], files)
    const room = Math.max(MAX_PRODUCT_IMAGES - total, 0)
    const accepted = res.images.slice(0, room)
    const overflow = res.images
      .slice(room)
      .map((file): IWizardImageRejection => ({ file, reason: 'limit' }))
    setRejected([...res.rejected, ...overflow])
    if (accepted.length > 0)
      onChange({ ...draft, added: [...draft.added, ...accepted] })
  }

  const discardNew = (index: number) => {
    const m = draft.mainFileIndex
    onChange({
      ...draft,
      added: draft.added.filter((_, i) => i !== index),
      mainFileIndex: m === index ? null : m !== null && m > index ? m - 1 : m,
    })
  }

  return (
    <div className="flex flex-col gap-4">
      {canUpload ? (
        <>
          <ImageDropZone
            onFiles={addFiles}
            disabled={full}
            full={full}
            rejected={rejected}
            onDismissRejected={() => setRejected([])}
          />
          <p className="text-sm text-muted-foreground">
            {t('product.editImagesNote', {
              count: total,
              max: MAX_PRODUCT_IMAGES,
            })}
          </p>
        </>
      ) : (
        <div
          role="note"
          className="flex gap-2.5 rounded-md bg-muted px-3 py-2.5 text-sm"
        >
          <Info
            className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground"
            aria-hidden="true"
          />
          <p className="min-w-0 break-words">
            {t('product.editImagesNotAllowed')}
          </p>
        </div>
      )}

      <ul
        aria-label={t('product.wizardStepImages')}
        className="grid grid-cols-[repeat(auto-fill,minmax(136px,1fr))] gap-3"
      >
        {product.image && (
          <Tile
            image={
              <ProductFileImage name={product.image} className="h-full w-full" />
            }
            isMain={!mainReplaced}
            gone={mainReplaced}
          >
            <Tag danger={mainReplaced}>
              {mainReplaced
                ? t('product.editImageWillReplace')
                : t('product.editImageCurrentMain')}
            </Tag>
          </Tile>
        )}

        {draft.added.map((file, i) => (
          <Tile
            key={getWizardFileKey(file)}
            image={<FilePreviewImage file={file} className="h-full w-full" />}
            isMain={mainIndex === i}
            isNew
          >
            {canUpload && (
              <>
                {mainIndex === i ? (
                  <span />
                ) : (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-7 min-w-0 px-1.5 text-xs"
                    aria-label={t('product.wizardImageMakeMainAria', {
                      name: file.name,
                    })}
                    onClick={() => onChange({ ...draft, mainFileIndex: i })}
                  >
                    {t('product.wizardImageMakeMain')}
                  </Button>
                )}
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7 shrink-0 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                  aria-label={t('product.wizardImageRemoveAria', {
                    name: file.name,
                  })}
                  title={t('product.editImageDiscard')}
                  onClick={() => discardNew(i)}
                >
                  <X />
                </Button>
              </>
            )}
          </Tile>
        ))}

        {gallery.map((name) => {
          const removed = draft.removed.includes(name)
          return (
            <Tile
              key={name}
              image={<ProductFileImage name={name} className="h-full w-full" />}
              gone={removed}
            >
              {canUpload &&
                (removed ? (
                  <>
                    <Tag danger>{t('product.editImageWillRemove')}</Tag>
                    {/* Đã đủ ảnh thì không khôi phục được (tổng sau khi lưu sẽ vượt giới hạn).
                        title đặt ở span vì nút bị khoá không nhận sự kiện chuột. */}
                    <span
                      className="shrink-0"
                      title={
                        full
                          ? t('product.wizardImagesFull', {
                              max: MAX_PRODUCT_IMAGES,
                            })
                          : undefined
                      }
                    >
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-7 min-w-0 px-1.5 text-xs"
                        disabled={full}
                        aria-label={t('product.editImageUndoAria', { name })}
                        onClick={() =>
                          onChange({
                            ...draft,
                            removed: draft.removed.filter((n) => n !== name),
                          })
                        }
                      >
                        {t('product.editImageUndo')}
                      </Button>
                    </span>
                  </>
                ) : (
                  <>
                    <span />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7 shrink-0 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                      aria-label={t('product.wizardImageRemoveAria', { name })}
                      title={t('product.wizardImageRemove')}
                      onClick={() =>
                        onChange({ ...draft, removed: [...draft.removed, name] })
                      }
                    >
                      <Trash2 />
                    </Button>
                  </>
                ))}
            </Tile>
          )
        })}
      </ul>
    </div>
  )
}
