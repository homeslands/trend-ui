import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { z } from 'zod'

// Ô số rỗng / null / NaN coi như chưa nhập
const emptyToUndefined = (v: unknown) =>
  v === '' || v === null || (typeof v === 'number' && Number.isNaN(v))
    ? undefined
    : v

export function useCreateProductWizardSchema() {
  const { t } = useTranslation(['product'])
  return useMemo(
    () =>
      z
        .object({
          name: z
            .string()
            .trim()
            .min(1, t('product.wizardNameRequired'))
            .max(255, t('product.wizardNameMax')),
          catalog: z.string().min(1, t('product.wizardCatalogRequired')),
          description: z.string().optional(),
          isLimit: z.boolean(),
          isTopSell: z.boolean(),
          isNew: z.boolean(),
          isCombo: z.boolean(),
          isGift: z.boolean(),
          isCustomPrice: z.boolean(),
          variants: z
            .array(
              z.object({
                size: z.string().min(1, t('product.wizardSizeRequired')),
                price: z.preprocess(
                  emptyToUndefined,
                  z
                    .number({
                      required_error: t('product.wizardPriceRequired'),
                      invalid_type_error: t('product.wizardPriceRequired'),
                    })
                    .min(0, t('product.wizardPriceMin')),
                ),
                costPrice: z.preprocess(
                  emptyToUndefined,
                  z
                    .number({
                      invalid_type_error: t('product.wizardCostPriceMin'),
                    })
                    .min(0, t('product.wizardCostPriceMin'))
                    .optional(),
                ),
              }),
            )
            .min(1, t('product.wizardVariantsRequired')),
          // Bước Khu bếp không bắt buộc: mỗi chi nhánh được tích phải có khu bếp
          chefAreas: z.array(
            z.object({
              branch: z.string().min(1),
              chefArea: z.string().min(1, t('product.wizardChefAreaRequired')),
            }),
          ),
        })
        .superRefine((data, ctx) => {
          const seen = new Set<string>()
          data.variants.forEach((v, i) => {
            if (v.size) {
              if (seen.has(v.size)) {
                ctx.addIssue({
                  code: z.ZodIssueCode.custom,
                  path: ['variants', i, 'size'],
                  message: t('product.wizardSizeDuplicate'),
                })
              }
              seen.add(v.size)
            }
            if (data.isGift && v.costPrice === undefined) {
              ctx.addIssue({
                code: z.ZodIssueCode.custom,
                path: ['variants', i, 'costPrice'],
                message: t('product.wizardCostPriceRequiredForGift'),
              })
            }
          })
        }),
    [t],
  )
}

export type TCreateProductWizardSchema = z.output<
  ReturnType<typeof useCreateProductWizardSchema>
>
// Giá trị form (dòng nháp có thể chưa có giá)
export type TCreateProductWizardFormValues = z.input<
  ReturnType<typeof useCreateProductWizardSchema>
>

export const CREATE_PRODUCT_WIZARD_DEFAULTS: TCreateProductWizardFormValues = {
  name: '',
  catalog: '',
  description: '',
  isLimit: false,
  isTopSell: false,
  isNew: false,
  isCombo: false,
  isGift: false,
  isCustomPrice: false,
  variants: [],
  chefAreas: [],
}

export const WIZARD_STEP_FIELDS: Record<
  0 | 1 | 2,
  (keyof TCreateProductWizardSchema)[]
> = {
  0: ['name', 'catalog', 'description'],
  1: ['variants'],
  2: ['chefAreas'],
}
