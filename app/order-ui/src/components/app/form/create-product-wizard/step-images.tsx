import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Info, Trash2 } from 'lucide-react'

import { Badge, Button } from '@/components/ui'
import { cn } from '@/lib/utils'
import {
  addWizardImages,
  getWizardFileKey,
  MAX_PRODUCT_IMAGES,
  moveImageToFront,
  type IWizardImageRejection,
} from '@/utils/create-product-wizard'
import FilePreviewImage from './file-preview'
import ImageDropZone from './image-drop-zone'

interface ICreateProductStepImagesProps {
  images: File[]
  onChange: (images: File[]) => void
  // Tài khoản không được BE cho tải ảnh (vd. SUPER_ADMIN) → khoá ô chọn ảnh
  canUpload?: boolean
}

export default function CreateProductStepImages({
  images,
  onChange,
  canUpload = true,
}: ICreateProductStepImagesProps) {
  const { t } = useTranslation(['product'])
  const [rejected, setRejected] = useState<IWizardImageRejection[]>([])
  const full = images.length >= MAX_PRODUCT_IMAGES
  const disabled = full || !canUpload

  const addFiles = (files: File[]) => {
    if (!canUpload || files.length === 0) return
    const res = addWizardImages(images, files)
    setRejected(res.rejected)
    if (res.images.length !== images.length) onChange(res.images)
  }

  return (
    <div className="flex flex-col gap-4">
      {!canUpload && (
        <div
          role="note"
          className="flex gap-2.5 rounded-md bg-muted px-3 py-2.5 text-sm"
        >
          <Info
            className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground"
            aria-hidden="true"
          />
          <p className="min-w-0 break-words">
            {t('product.wizardImagesNotAllowed')}
          </p>
        </div>
      )}
      <ImageDropZone
        onFiles={addFiles}
        disabled={disabled}
        full={full && canUpload}
        rejected={rejected}
        onDismissRejected={() => setRejected([])}
      />

      {images.length === 0 ? (
        canUpload && (
          <p className="text-sm text-muted-foreground">
            {t('product.wizardImagesEmpty')}
          </p>
        )
      ) : (
        <div className="flex flex-col gap-2">
          <span className="text-xs text-muted-foreground">
            {t('product.wizardImagesCount', {
              count: images.length,
              max: MAX_PRODUCT_IMAGES,
            })}
          </span>
          <ul
            aria-label={t('product.wizardStepImages')}
            className="grid grid-cols-[repeat(auto-fill,minmax(136px,1fr))] gap-3"
          >
            {images.map((file, i) => (
              <li
                key={getWizardFileKey(file)}
                className={cn(
                  'relative flex flex-col overflow-hidden rounded-md border bg-background',
                  i === 0 && 'border-primary',
                )}
              >
                <FilePreviewImage
                  file={file}
                  className="aspect-square w-full"
                />
                {i === 0 && (
                  <Badge className="absolute left-1.5 top-1.5 px-1.5 py-0 text-[11px]">
                    {t('product.wizardImageMain')}
                  </Badge>
                )}
                <div className="flex items-center justify-between gap-1 border-t p-1">
                  {i === 0 ? (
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
                      onClick={() => onChange(moveImageToFront(images, i))}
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
                    title={t('product.wizardImageRemove')}
                    onClick={() => onChange(images.filter((_, j) => j !== i))}
                  >
                    <Trash2 />
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
