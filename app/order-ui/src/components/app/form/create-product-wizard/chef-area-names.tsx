import { Fragment } from 'react'
import { useTranslation } from 'react-i18next'

import { useBranch, useGetChefAreas } from '@/hooks'
import type { ICreateProductWizardChefArea } from '@/utils/create-product-wizard'

interface IChefAreaNames {
  branch: string
  chefArea: string
}

interface IChefAreaNamesProps {
  value: ICreateProductWizardChefArea
  children: (names: IChefAreaNames) => React.ReactNode
}

// Tên chi nhánh / khu bếp của một lựa chọn; chưa tải xong tên thì hiện slug
export function ChefAreaNames({ value, children }: IChefAreaNamesProps) {
  const { data: branchData } = useBranch()
  const { data: chefAreaData } = useGetChefAreas(value.branch)
  const branch =
    branchData?.result?.find((b) => b.slug === value.branch)?.name ??
    value.branch
  const chefArea =
    chefAreaData?.result?.find((a) => a.slug === value.chefArea)?.name ??
    value.chefArea
  return <>{children({ branch, chefArea })}</>
}

interface IChefAreaPairListProps {
  items: ICreateProductWizardChefArea[]
  separator: string
}

// "Chi nhánh A – Bếp nước, Chi nhánh B – Bếp bar" (chỉ chữ, không bọc phần tử)
export function ChefAreaPairList({ items, separator }: IChefAreaPairListProps) {
  const { t } = useTranslation(['product'])
  return (
    <>
      {items.map((item, i) => (
        <Fragment key={item.branch}>
          {i > 0 && separator}
          <ChefAreaNames value={item}>
            {({ branch, chefArea }) =>
              t('product.wizardChefAreaPair', { branch, chefArea })
            }
          </ChefAreaNames>
        </Fragment>
      ))}
    </>
  )
}
