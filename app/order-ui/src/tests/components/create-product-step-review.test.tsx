import { describe, it, expect, vi } from 'vitest'
import { render, screen, within, fireEvent } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { FormProvider, useForm } from 'react-hook-form'

import vi_ from '@/locales/vi/product.json'

const dict = (vi_ as unknown as { product: Record<string, string> }).product
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (k: string, o?: Record<string, unknown>) =>
      (dict[k.replace('product.', '')] ?? k).replace(/\{\{(\w+)\}\}/g, (_, n) =>
        String(o?.[n] ?? ''),
      ),
  }),
}))
vi.mock('@/hooks', () => ({
  useBranch: () => ({ data: { result: [{ slug: 'b1', name: 'Chi nhánh 1' }] } }),
  useGetChefAreas: () => ({ data: { result: [{ slug: 'ca1', name: 'Bếp nước' }] } }),
}))

import CreateProductStepReview from '@/components/app/form/create-product-wizard/step-review'
import { CREATE_PRODUCT_WIZARD_DEFAULTS } from '@/schemas'
import {
  STEP_CHEF_AREA,
  STEP_IMAGES,
  STEP_INFO,
  STEP_PRICE,
} from '@/components/app/form/create-product-wizard/wizard-steps'

const SIZES = [
  { slug: 's', name: 'S', description: '' },
  { slug: 'm', name: 'M', description: '' },
  { slug: 'l', name: 'L', description: '' },
]

function setup(values: Record<string, unknown>, images: File[] = []) {
  const onEdit = vi.fn()
  function Wrapper() {
    const form = useForm({
      defaultValues: { ...CREATE_PRODUCT_WIZARD_DEFAULTS, name: 'Trà sữa', ...values },
    })
    return (
      <FormProvider {...form}>
        <CreateProductStepReview images={images} sizes={SIZES} onEdit={onEdit} />
      </FormProvider>
    )
  }
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Wrapper />
    </QueryClientProvider>,
  )
  return { onEdit }
}

describe('CreateProductStepReview', () => {
  it('multiple sizes: price range in the preview and a "Giá" section listing every size', () => {
    const { onEdit } = setup({
      variants: [
        { size: 's', price: 35000 },
        { size: 'm', price: 42000, costPrice: 15000 },
        { size: 'l', price: 49000 },
      ],
    })
    const info = screen.getByRole('region', { name: dict.wizardStepInfo })
    expect(within(info).getByText('35,000 đ – 49,000 đ')).toBeInTheDocument()
    const price = screen.getByRole('region', { name: dict.wizardStepPrice })
    expect(within(price).getByText('Size S')).toBeInTheDocument()
    expect(within(price).getByText('Size L')).toBeInTheDocument()
    expect(within(price).getByText(/vốn 15,000 đ/)).toBeInTheDocument()
    fireEvent.click(
      within(price).getByRole('button', { name: `Sửa phần ${dict.wizardStepPrice}` }),
    )
    expect(onEdit).toHaveBeenCalledWith(STEP_PRICE)
  })

  it('hides empty description and options; shows them when present', () => {
    setup({ variants: [{ size: 'm', price: 20000 }] })
    const info = screen.getByRole('region', { name: dict.wizardStepInfo })
    expect(within(info).queryByText(dict.wizardIsNew)).not.toBeInTheDocument()
    expect(within(info).queryByText('—')).not.toBeInTheDocument()
  })

  it('shows options as badges and the description in the preview', () => {
    setup({
      variants: [{ size: 'm', price: 20000 }],
      isNew: true,
      description: 'Uống lạnh',
    })
    const info = screen.getByRole('region', { name: dict.wizardStepInfo })
    expect(within(info).getByText(dict.wizardIsNew)).toBeInTheDocument()
    expect(within(info).getByText('Uống lạnh')).toBeInTheDocument()
  })

  it('no image: placeholder in the preview that goes to the images step; no images section', () => {
    const { onEdit } = setup({ variants: [{ size: 'm', price: 20000 }] })
    expect(screen.getByText(dict.wizardReviewNoImages)).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: /Ảnh/ })).not.toBeInTheDocument()
    fireEvent.click(screen.getByText(dict.wizardReviewNoImages))
    expect(onEdit).toHaveBeenCalledWith(STEP_IMAGES)
  })

  it('no chef area: warning with the reason; chef area "Sửa" goes to its step', () => {
    const { onEdit } = setup({ variants: [{ size: 'm', price: 20000 }], chefAreas: [] })
    const chef = screen.getByRole('region', { name: dict.wizardStepChefArea })
    expect(within(chef).getByText(dict.wizardReviewNoChefArea)).toBeInTheDocument()
    expect(within(chef).getByText(dict.wizardChefAreaNoneWarning)).toBeInTheDocument()
    fireEvent.click(within(chef).getByRole('button', { name: /Sửa/ }))
    expect(onEdit).toHaveBeenCalledWith(STEP_CHEF_AREA)
  })

  it('chef area: branch name and the chef area as a badge', () => {
    setup({
      variants: [{ size: 'm', price: 20000 }],
      chefAreas: [{ branch: 'b1', chefArea: 'ca1' }],
    })
    const chef = screen.getByRole('region', { name: dict.wizardStepChefArea })
    expect(within(chef).getByText('Chi nhánh 1')).toBeInTheDocument()
    expect(within(chef).getByText('Bếp nước')).toBeInTheDocument()
  })

  it('preview "Sửa" goes to the info step; edit text is hidden below sm (icon only)', () => {
    const { onEdit } = setup({ variants: [{ size: 'm', price: 20000 }] })
    const btn = screen.getByRole('button', { name: `Sửa phần ${dict.wizardStepInfo}` })
    expect(within(btn).getByText(dict.wizardReviewEdit)).toHaveClass('hidden', 'sm:inline')
    fireEvent.click(btn)
    expect(onEdit).toHaveBeenCalledWith(STEP_INFO)
  })
})
