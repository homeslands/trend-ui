import { useEffect } from 'react'
import { useFieldArray, useFormContext, useWatch } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { X } from 'lucide-react'
import { NumericFormat } from 'react-number-format'

import {
  Button,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui'
import { useSize } from '@/hooks'
import { cn } from '@/lib/utils'
import type { TCreateProductWizardFormValues } from '@/schemas'
import { getDefaultVariants, getUnusedSizes } from '@/utils/create-product-wizard'
import {
  isMoneyInputAllowed,
  MONEY_INPUT_FORMAT,
  toMoneyValue,
} from '@/utils/money-input'

interface IMoneyFieldProps {
  index: number
  name: 'price' | 'costPrice'
  ariaLabel: string
  label?: React.ReactNode
  hint?: React.ReactNode
}

function MoneyField({ index, name, ariaLabel, label, hint }: IMoneyFieldProps) {
  const { control } = useFormContext<TCreateProductWizardFormValues>()
  return (
    <FormField
      control={control}
      name={`variants.${index}.${name}`}
      render={({ field }) => (
        <FormItem className="min-w-0">
          {label && <FormLabel>{label}</FormLabel>}
          <div className="relative">
            <FormControl>
              {/* Ô chữ có phân tách nghìn (35,000); form vẫn lưu số. Không dùng type=number
                  nên lăn chuột không đổi được giá. */}
              <NumericFormat
                {...MONEY_INPUT_FORMAT}
                customInput={Input}
                isAllowed={isMoneyInputAllowed}
                inputMode="numeric"
                autoComplete="off"
                className="pr-7 tabular-nums"
                aria-label={ariaLabel}
                name={field.name}
                getInputRef={field.ref}
                onBlur={field.onBlur}
                value={typeof field.value === 'number' ? field.value : ''}
                onValueChange={(values) => field.onChange(toMoneyValue(values))}
              />
            </FormControl>
            <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">
              đ
            </span>
          </div>
          {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
          <FormMessage />
        </FormItem>
      )}
    />
  )
}

interface ICreateProductStepPriceProps {
  onReadyChange?: (ready: boolean) => void
}

export default function CreateProductStepPrice({ onReadyChange }: ICreateProductStepPriceProps) {
  const { t } = useTranslation(['product'])
  const { control } = useFormContext<TCreateProductWizardFormValues>()
  const { fields, append, remove, replace } = useFieldArray({ control, name: 'variants' })
  const isGift = useWatch({ control, name: 'isGift' })
  const variants = useWatch({ control, name: 'variants' }) ?? []
  const { data, isLoading, isError, refetch } = useSize()

  const sizes = data?.result ?? []
  const loaded = !isLoading && !isError && !!data
  const ready = loaded && sizes.length > 0

  useEffect(() => {
    onReadyChange?.(ready)
  }, [ready, onReadyChange])

  useEffect(() => {
    if (ready && fields.length === 0) replace(getDefaultVariants(sizes))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, fields.length])

  if (isLoading) {
    return (
      <div className="flex flex-col gap-3" aria-busy="true">
        <div className="h-10 animate-pulse rounded-md bg-muted" />
        <div className="h-10 animate-pulse rounded-md bg-muted" />
      </div>
    )
  }

  if (isError) {
    return (
      <div className="flex flex-col items-start gap-2 text-sm">
        <span className="text-destructive">{t('product.wizardSizesLoadError')}</span>
        <Button type="button" variant="outline" size="sm" onClick={() => refetch()}>
          {t('product.wizardSizesRetry')}
        </Button>
      </div>
    )
  }

  if (sizes.length === 0) {
    return <p className="text-sm text-muted-foreground">{t('product.wizardSizesEmpty')}</p>
  }

  const costLabel = (
    <>
      {t('product.wizardCostPriceLabel')}
      {isGift && <span className="text-destructive"> *</span>}
    </>
  )
  const priceLabel = (
    <>
      {t('product.wizardPriceLabel')} <span className="text-destructive">*</span>
    </>
  )
  const nameOf = (slug: string) => sizes.find((s) => s.slug === slug)?.name ?? slug
  const unused = getUnusedSizes(sizes, variants)

  if (sizes.length === 1 && fields.length <= 1) {
    const slug = variants[0]?.size ?? sizes[0].slug
    return (
      <div className="flex flex-col gap-4">
        <div className="w-fit rounded-md bg-muted px-3 py-1.5 text-sm">
          {t('product.wizardSinglePreselected', { name: nameOf(slug) })}
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <MoneyField index={0} name="price" label={priceLabel} ariaLabel={t('product.wizardPriceLabel')} />
          <MoneyField
            index={0}
            name="costPrice"
            label={costLabel}
            ariaLabel={t('product.wizardCostPriceLabel')}
            // Quà tặng: giá vốn bắt buộc (dấu * ở nhãn) thay cho dòng gợi ý
            hint={isGift ? undefined : t('product.wizardSingleCostHint')}
          />
        </div>
        <span className="text-xs text-muted-foreground">{t('product.wizardSingleSizeHint')}</span>
      </div>
    )
  }

  const rowGrid = 'grid grid-cols-[90px_minmax(0,1fr)_minmax(0,1fr)_32px] items-start gap-2 sm:grid-cols-[110px_minmax(0,1fr)_minmax(0,1fr)_36px]'

  return (
    <div className="flex flex-col gap-2">
      <div className={cn(rowGrid, 'text-xs text-muted-foreground')}>
        <span>{t('product.wizardSizeColumn')}</span>
        <span>{priceLabel}</span>
        <span>{costLabel}</span>
        <span />
      </div>
      {fields.map((row, i) => {
        const current = variants[i]?.size ?? row.size
        const options = sizes.filter((s) => s.slug === current || unused.some((u) => u.slug === s.slug))
        return (
          <div key={row.id} className={rowGrid}>
            <FormField
              control={control}
              name={`variants.${i}.size`}
              render={({ field }) => (
                <FormItem className="min-w-0">
                  <Select value={field.value} onValueChange={field.onChange}>
                    <FormControl>
                      <SelectTrigger aria-label={`${t('product.wizardSizeColumn')} ${i + 1}`}>
                        <SelectValue />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      {options.map((s) => (
                        <SelectItem key={s.slug} value={s.slug}>
                          {s.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )}
            />
            <MoneyField
              index={i}
              name="price"
              ariaLabel={`${t('product.wizardPriceLabel')} ${nameOf(current)}`}
            />
            <MoneyField
              index={i}
              name="costPrice"
              ariaLabel={`${t('product.wizardCostPriceLabel')} ${nameOf(current)}`}
            />
            {fields.length > 1 ? (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-9 w-8 sm:w-9"
                aria-label={t('product.wizardRemoveSize', { name: nameOf(current) })}
                onClick={() => remove(i)}
              >
                <X className="h-4 w-4" />
              </Button>
            ) : (
              <span />
            )}
          </div>
        )
      })}
      {unused.length > 0 ? (
        <Button
          type="button"
          variant="link"
          className="h-auto w-fit p-0"
          onClick={() => append({ size: unused[0].slug, price: undefined, costPrice: undefined })}
        >
          {t('product.wizardAddSize')}
        </Button>
      ) : (
        <span className="text-xs text-muted-foreground">{t('product.wizardSizesAllUsed')}</span>
      )}
    </div>
  )
}
