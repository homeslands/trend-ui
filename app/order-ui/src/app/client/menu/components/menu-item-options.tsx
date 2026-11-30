import { useTranslation } from 'react-i18next'

import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui'
import { ProductImage } from '@/assets/images'
import { publicFileURL } from '@/constants'
import { useIsMobile } from '@/hooks'
import { cn } from '@/lib/utils'
import { IMenuItem } from '@/types'
import { formatCurrency } from '@/utils'
import { useMenuItemOptions } from '../hooks/use-menu-item-options'
import { MenuItemOptionFields } from './menu-item-option-fields'

interface IMenuItemOptionsProps {
  item: IMenuItem | null
  onClose: () => void
}

/** Bảng chọn size / ghi chú / số lượng cho món nhiều size. Điện thoại: trượt từ dưới; web: hộp thoại. */
export function MenuItemOptions({ item, onClose }: IMenuItemOptionsProps) {
  const isMobile = useIsMobile()
  const open = !!item
  const handleOpenChange = (next: boolean) => {
    if (!next) onClose()
  }

  if (isMobile) {
    return (
      <Sheet open={open} onOpenChange={handleOpenChange}>
        <SheetContent side="bottom" className="overflow-y-auto px-4 pb-[calc(1rem+env(safe-area-inset-bottom))] rounded-t-2xl max-h-[90dvh]">
          {item && <MenuItemOptionsBody key={item.slug} item={item} onDone={onClose} variant="sheet" />}
        </SheetContent>
      </Sheet>
    )
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="max-w-md">
        {item && <MenuItemOptionsBody key={item.slug} item={item} onDone={onClose} variant="dialog" />}
      </DialogContent>
    </Dialog>
  )
}

interface IMenuItemOptionsBodyProps {
  item: IMenuItem
  onDone: () => void
  variant: 'sheet' | 'dialog'
}

export function MenuItemOptionsBody({ item, onDone, variant }: IMenuItemOptionsBodyProps) {
  const { t } = useTranslation('menu')
  const options = useMenuItemOptions(item)
  const product = item.product
  const imageSrc = product.image ? `${publicFileURL}/${product.image}` : ProductImage

  const Header = variant === 'sheet' ? SheetHeader : DialogHeader
  const Title = variant === 'sheet' ? SheetTitle : DialogTitle
  const Description = variant === 'sheet' ? SheetDescription : DialogDescription

  const handleConfirm = () => {
    if (options.addToCart()) onDone()
  }

  return (
    <div className="flex flex-col gap-5">
      <Header className="flex-row gap-3 items-start pr-8 space-y-0 text-left">
        <img src={imageSrc} alt="" className="object-cover w-16 h-16 rounded-xl shrink-0 bg-muted" />
        <div className="min-w-0">
          <Title className="text-lg leading-snug">{product.name}</Title>
          <Description className={cn('text-sm', !product.description && 'sr-only')}>
            {product.description || t('menu.chooseOptionsFor', { name: product.name })}
          </Description>
        </div>
      </Header>

      <MenuItemOptionFields
        options={options}
        idPrefix={`menu-item-${item.slug}`}
        quantityAction={
          <Button
            type="button"
            onClick={handleConfirm}
            disabled={!options.canAdd}
            className="flex-1 h-12 text-base font-bold text-white rounded-full"
          >
            {t('menu.addToCartWithTotal', { total: formatCurrency(options.total) })}
          </Button>
        }
      />
    </div>
  )
}
