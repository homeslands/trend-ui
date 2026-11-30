import { Fragment, useState, type ReactNode } from 'react'
import { useFormContext } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { ChevronDown } from 'lucide-react'

import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
  Input,
  Switch,
  Textarea,
} from '@/components/ui'
import { CatalogSelect } from '@/components/app/select'
import { cn } from '@/lib/utils'
import type { TCreateProductWizardFormValues } from '@/schemas'

type TFlagName = 'isLimit' | 'isTopSell' | 'isNew' | 'isCombo' | 'isGift' | 'isCustomPrice'

const FLAGS: { name: TFlagName; labelKey: string; hintKey?: string }[] = [
  { name: 'isLimit', labelKey: 'product.wizardIsLimit', hintKey: 'product.wizardIsLimitHint' },
  { name: 'isTopSell', labelKey: 'product.wizardIsTopSell' },
  { name: 'isNew', labelKey: 'product.wizardIsNew' },
  { name: 'isCombo', labelKey: 'product.wizardIsCombo' },
  { name: 'isGift', labelKey: 'product.wizardIsGift' },
  { name: 'isCustomPrice', labelKey: 'product.wizardIsCustomPrice' },
]

interface ICreateProductStepInfoProps {
  // Nội dung chèn ngay dưới công tắc "Giới hạn số lượng" (vd. ô số lượng mặc định khi sửa món)
  limitSlot?: ReactNode
  // Mở sẵn phần "Tùy chọn thêm" khi mount
  defaultOpen?: boolean
}

export default function CreateProductStepInfo({
  limitSlot,
  defaultOpen = false,
}: ICreateProductStepInfoProps = {}) {
  const { t } = useTranslation(['product'])
  const { control, watch } = useFormContext<TCreateProductWizardFormValues>()
  const [open, setOpen] = useState(defaultOpen)

  // defaultOpen: giữ mở để ô bắt buộc (vd. số lượng mặc định) và lỗi của nó luôn thấy được
  const isOpen = open || defaultOpen
  const flagsOn = FLAGS.filter((f) => watch(f.name)).length

  return (
    <div className="flex flex-col gap-4">
      <FormField
        control={control}
        name="name"
        render={({ field }) => (
          <FormItem>
            <FormLabel>
              {t('product.wizardName')} <span className="text-destructive">*</span>
            </FormLabel>
            <FormControl>
              <Input {...field} placeholder={t('product.wizardNamePlaceholder')} />
            </FormControl>
            <FormMessage />
          </FormItem>
        )}
      />
      <FormField
        control={control}
        name="catalog"
        render={({ field }) => (
          <FormItem>
            <FormLabel>
              {t('product.wizardCatalog')} <span className="text-destructive">*</span>
            </FormLabel>
            <FormControl>
              <CatalogSelect value={field.value} onChange={field.onChange} />
            </FormControl>
            <FormMessage />
          </FormItem>
        )}
      />
      <FormField
        control={control}
        name="description"
        render={({ field }) => (
          <FormItem>
            <FormLabel>{t('product.wizardDescription')}</FormLabel>
            <FormControl>
              <Textarea
                {...field}
                value={field.value ?? ''}
                placeholder={t('product.wizardDescriptionPlaceholder')}
              />
            </FormControl>
            <FormMessage />
          </FormItem>
        )}
      />
      <Collapsible open={isOpen} onOpenChange={setOpen} className="rounded-md border">
        <CollapsibleTrigger className="flex w-full items-center justify-between px-3 py-2 text-sm font-medium">
          <span>{t('product.wizardMoreOptions')}</span>
          <span className="flex items-center gap-1 text-xs font-normal text-muted-foreground">
            {flagsOn
              ? t('product.wizardMoreOptionsOn', { count: flagsOn })
              : t('product.wizardMoreOptionsNone')}
            <ChevronDown className={cn('h-4 w-4 transition-transform', isOpen && 'rotate-180')} />
          </span>
        </CollapsibleTrigger>
        {/* Không đặt class display (grid/flex) lên CollapsibleContent: nó ghi đè thuộc tính
            hidden lúc đóng và để lại một khung rỗng. Lưới nằm ở div bên trong. */}
        <CollapsibleContent className="border-t">
          <div className="grid grid-cols-1 gap-x-4 gap-y-1 px-3 py-2 sm:grid-cols-2">
          {FLAGS.map((f) => (
            <Fragment key={f.name}>
            <FormField
              control={control}
              name={f.name}
              render={({ field }) => (
                <FormItem className="flex items-center justify-between gap-4 space-y-0 py-1.5">
                  <div className="flex min-w-0 flex-col">
                    <FormLabel className="font-normal">{t(f.labelKey)}</FormLabel>
                    {f.hintKey && (
                      <span className="text-xs text-muted-foreground">{t(f.hintKey)}</span>
                    )}
                  </div>
                  <FormControl>
                    <Switch checked={!!field.value} onCheckedChange={field.onChange} />
                  </FormControl>
                </FormItem>
              )}
            />
            {f.name === 'isLimit' && limitSlot && (
              <div className="sm:col-span-2">{limitSlot}</div>
            )}
            </Fragment>
          ))}
          </div>
        </CollapsibleContent>
      </Collapsible>
    </div>
  )
}
