import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { FormProvider, useForm, type UseFormReturn } from 'react-hook-form'

import vi_ from '@/locales/vi/product.json'

const dict = (vi_ as unknown as { product: Record<string, string> }).product
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (k: string, o?: { name?: string }) =>
      (dict[k.replace('product.', '')] ?? k).replace('{{name}}', o?.name ?? ''),
  }),
}))

const useSizeMock = vi.fn()
vi.mock('@/hooks', () => ({ useSize: () => useSizeMock() }))

import CreateProductStepPrice from '@/components/app/form/create-product-wizard/step-price'
import { CREATE_PRODUCT_WIZARD_DEFAULTS, type TCreateProductWizardFormValues } from '@/schemas'

const mk = (slug: string) => ({ slug, name: slug.toUpperCase(), description: '' })
const ok = (n: number) => ({
  data: { result: ['m', 's', 'l'].slice(0, n).map(mk) },
  isLoading: false,
  isError: false,
  refetch: vi.fn(),
})

let formRef: UseFormReturn<TCreateProductWizardFormValues>
function Wrapper({ isGift = false, onReadyChange }: { isGift?: boolean; onReadyChange?: (r: boolean) => void }) {
  const form = useForm<TCreateProductWizardFormValues>({
    defaultValues: { ...CREATE_PRODUCT_WIZARD_DEFAULTS, isGift },
  })
  formRef = form
  return (
    <FormProvider {...form}>
      <CreateProductStepPrice onReadyChange={onReadyChange} />
    </FormProvider>
  )
}

describe('CreateProductStepPrice', () => {
  beforeEach(() => useSizeMock.mockReset())

  it('1 size: hides the size select and stores the typed price', async () => {
    useSizeMock.mockReturnValue(ok(1))
    const onReady = vi.fn()
    render(<Wrapper onReadyChange={onReady} />)
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument()
    expect(await screen.findByText(/chọn sẵn/)).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText(/Giá bán/), { target: { value: '35000' } })
    await waitFor(() => expect(formRef.getValues('variants')[0]).toMatchObject({ size: 'm', price: 35000 }))
    expect(onReady).toHaveBeenLastCalledWith(true)
  })

  it('3 sizes: adds rows until sizes are used up', async () => {
    useSizeMock.mockReturnValue(ok(3))
    render(<Wrapper />)
    expect(await screen.findAllByRole('combobox')).toHaveLength(1)
    fireEvent.click(screen.getByText('+ Thêm size khác'))
    fireEvent.click(screen.getByText('+ Thêm size khác'))
    await waitFor(() => expect(formRef.getValues('variants')).toHaveLength(3))
    expect(screen.queryByText('+ Thêm size khác')).not.toBeInTheDocument()
    expect(screen.getAllByRole('combobox')).toHaveLength(3)
  })

  it('loading: not ready', () => {
    useSizeMock.mockReturnValue({ data: undefined, isLoading: true, isError: false, refetch: vi.fn() })
    const onReady = vi.fn()
    render(<Wrapper onReadyChange={onReady} />)
    expect(onReady).toHaveBeenLastCalledWith(false)
  })

  it('error: shows retry that calls refetch', () => {
    const state = { data: undefined, isLoading: false, isError: true, refetch: vi.fn() }
    useSizeMock.mockReturnValue(state)
    const onReady = vi.fn()
    render(<Wrapper onReadyChange={onReady} />)
    fireEvent.click(screen.getByRole('button', { name: 'Tải lại' }))
    expect(state.refetch).toHaveBeenCalled()
    expect(onReady).toHaveBeenLastCalledWith(false)
  })

  it('empty: shows message, not ready', () => {
    useSizeMock.mockReturnValue({ data: { result: [] }, isLoading: false, isError: false, refetch: vi.fn() })
    const onReady = vi.fn()
    render(<Wrapper onReadyChange={onReady} />)
    expect(screen.getByText(/Chưa có size/)).toBeInTheDocument()
    expect(onReady).toHaveBeenLastCalledWith(false)
  })

  it('gift: cost price label gets an asterisk', async () => {
    useSizeMock.mockReturnValue(ok(1))
    render(<Wrapper isGift />)
    await screen.findByText(/chọn sẵn/)
    expect(screen.getByText(/Giá vốn/, { selector: 'label' }).textContent).toContain('*')
  })

  it('1 size: cost field explains it is optional; gift replaces the hint with the required marker', async () => {
    useSizeMock.mockReturnValue(ok(1))
    const { unmount } = render(<Wrapper />)
    expect(await screen.findByText(dict.wizardSingleCostHint)).toBeInTheDocument()
    unmount()
    render(<Wrapper isGift />)
    await screen.findByText(/chọn sẵn/)
    expect(screen.queryByText(dict.wizardSingleCostHint)).not.toBeInTheDocument()
  })

  it('money inputs are text fields with thousand separators; the form keeps numbers', async () => {
    useSizeMock.mockReturnValue(ok(1))
    render(<Wrapper />)
    const price = await screen.findByLabelText(/Giá bán/)
    // Ô chữ (không phải type=number) → lăn chuột không đổi giá
    expect(price).toHaveAttribute('type', 'text')
    expect(price).toHaveAttribute('inputmode', 'numeric')
    fireEvent.change(price, { target: { value: '1250000' } })
    expect(price).toHaveValue('1,250,000')
    await waitFor(() =>
      expect(formRef.getValues('variants')[0]?.price).toBe(1250000),
    )
    const cost = screen.getByLabelText(/Giá vốn/)
    fireEvent.change(cost, { target: { value: '12000' } })
    expect(cost).toHaveValue('12,000')
    await waitFor(() =>
      expect(formRef.getValues('variants')[0]?.costPrice).toBe(12000),
    )
    // Xoá trắng → undefined (không phải 0)
    fireEvent.change(cost, { target: { value: '' } })
    await waitFor(() =>
      expect(formRef.getValues('variants')[0]?.costPrice).toBeUndefined(),
    )
  })

  it('money inputs reject letters, negatives and amounts above the maximum', async () => {
    useSizeMock.mockReturnValue(ok(1))
    render(<Wrapper />)
    const price = await screen.findByLabelText(/Giá bán/)
    fireEvent.change(price, { target: { value: '35000' } })
    expect(price).toHaveValue('35,000')
    fireEvent.change(price, { target: { value: '-35000' } })
    expect(price).toHaveValue('35,000')
    fireEvent.change(price, { target: { value: '1000000000' } })
    expect(price).toHaveValue('35,000')
    await waitFor(() =>
      expect(formRef.getValues('variants')[0]?.price).toBe(35000),
    )
  })
})
