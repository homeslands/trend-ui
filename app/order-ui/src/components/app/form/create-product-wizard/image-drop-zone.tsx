import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ImagePlus, X } from 'lucide-react'

import { Button } from '@/components/ui'
import { cn } from '@/lib/utils'
import {
  MAX_PRODUCT_IMAGES,
  type IWizardImageRejection,
} from '@/utils/create-product-wizard'

const REJECT_KEYS: Record<IWizardImageRejection['reason'], string> = {
  type: 'product.wizardImageRejectedType',
  size: 'product.wizardImageRejectedSize',
  limit: 'product.wizardImageRejectedLimit',
}

interface IImageDropZoneProps {
  onFiles: (files: File[]) => void
  disabled: boolean
  // Đã đủ ảnh → câu gợi ý đổi thành "Đã đủ … ảnh"
  full: boolean
  rejected: IWizardImageRejection[]
  onDismissRejected: () => void
}

// Khung kéo thả / chọn ảnh + hộp báo ảnh bị từ chối (dùng chung cho tạo món và sửa món)
export default function ImageDropZone({
  onFiles,
  disabled,
  full,
  rejected,
  onDismissRejected,
}: IImageDropZoneProps) {
  const { t } = useTranslation(['product'])
  const inputId = useId()
  const [dragOver, setDragOver] = useState(false)

  return (
    <>
      <label
        htmlFor={inputId}
        onDragOver={(e) => {
          e.preventDefault()
          if (!disabled) setDragOver(true)
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault()
          setDragOver(false)
          onFiles(Array.from(e.dataTransfer.files))
        }}
        className={cn(
          'flex cursor-pointer flex-col items-center gap-1.5 rounded-md border-2 border-dashed px-4 py-6 text-center transition-colors',
          'focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2 hover:border-primary/60 hover:bg-muted/40',
          dragOver && !disabled && 'border-primary bg-primary/5',
          disabled &&
            'cursor-not-allowed opacity-60 hover:border-border hover:bg-transparent',
        )}
      >
        <ImagePlus
          className="h-6 w-6 text-muted-foreground"
          aria-hidden="true"
        />
        <span id={`${inputId}-title`} className="text-sm font-medium">
          {t('product.wizardImagesDrop')}
        </span>
        <span id={`${inputId}-hint`} className="text-xs text-muted-foreground">
          {full
            ? t('product.wizardImagesFull', { max: MAX_PRODUCT_IMAGES })
            : t('product.wizardImagesDropHint', { max: MAX_PRODUCT_IMAGES })}
        </span>
        <input
          id={inputId}
          type="file"
          accept="image/*"
          multiple
          disabled={disabled}
          aria-labelledby={`${inputId}-title`}
          aria-describedby={`${inputId}-hint`}
          className="sr-only"
          onChange={(e) => {
            onFiles(Array.from(e.target.files ?? []))
            // Cho phép chọn lại đúng tệp vừa chọn
            e.target.value = ''
          }}
        />
      </label>

      {rejected.length > 0 && (
        <div
          role="alert"
          className="flex items-start justify-between gap-3 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive"
        >
          <div className="flex min-w-0 flex-col gap-0.5">
            <span className="font-medium">
              {t('product.wizardImageRejectedTitle')}
            </span>
            <ul className="flex flex-col gap-0.5">
              {rejected.map((r, i) => (
                <li key={i} className="break-words">
                  {t(REJECT_KEYS[r.reason], {
                    name: r.file.name,
                    max: MAX_PRODUCT_IMAGES,
                  })}
                </li>
              ))}
            </ul>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-6 w-6 shrink-0 text-destructive hover:bg-destructive/10 hover:text-destructive"
            aria-label={t('product.wizardImageRejectedDismiss')}
            onClick={onDismissRejected}
          >
            <X className="h-4 w-4" />
          </Button>
        </div>
      )}
    </>
  )
}
