import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { z } from 'zod'

import type { IProduct } from '@/types'
import type { TEditProductInfoValues } from '@/utils/edit-product-wizard'

// Ô số rỗng / NaN coi như chưa nhập
const emptyToUndefined = (v: unknown) =>
  v === '' || v === null || (typeof v === 'number' && Number.isNaN(v))
    ? undefined
    : v

// Bật "Giới hạn số lượng" từ trạng thái tắt → BE bắt buộc số lượng mặc định (115007)
export const needsDefaultQuantity = (
  product: Pick<IProduct, 'isLimit'>,
  isLimit: boolean,
): boolean => isLimit && !product.isLimit

export function useEditProductWizardSchema(product: Pick<IProduct, 'isLimit'>) {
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
          description: z.string(),
          isLimit: z.boolean(),
          isTopSell: z.boolean(),
          isNew: z.boolean(),
          isCombo: z.boolean(),
          isGift: z.boolean(),
          isCustomPrice: z.boolean(),
          // Chỉ kiểm tra khi cần (superRefine); tắt lại thì bỏ qua giá trị đã nhập
          defaultQuantity: z.preprocess(
            emptyToUndefined,
            z.number().optional(),
          ),
        })
        .superRefine((data, ctx) => {
          if (!needsDefaultQuantity(product, data.isLimit)) return
          const q = data.defaultQuantity
          if (q === undefined || !Number.isInteger(q) || q < 1) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              path: ['defaultQuantity'],
              message: t('product.editDefaultQuantityRequired'),
            })
          }
        }),
    [t, product],
  )
}

export const getEditProductInfoDefaults = (
  product: IProduct,
): TEditProductInfoValues => ({
  name: product.name ?? '',
  catalog: product.catalog?.slug ?? '',
  description: product.description ?? '',
  isLimit: !!product.isLimit,
  isTopSell: !!product.isTopSell,
  isNew: !!product.isNew,
  isCombo: !!product.isCombo,
  isGift: !!product.isGift,
  isCustomPrice: !!product.isCustomPrice,
  defaultQuantity: undefined,
})

export const EDIT_PRODUCT_INFO_FIELDS: (keyof TEditProductInfoValues)[] = [
  'name',
  'catalog',
  'description',
  'defaultQuantity',
]
