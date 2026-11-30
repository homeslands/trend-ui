import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { FormProvider, useForm } from 'react-hook-form'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

import vi_ from '@/locales/vi/product.json'

const dict = (vi_ as unknown as { product: Record<string, string> }).product
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (k: string, o?: { count?: number }) =>
      (dict[k.replace('product.', '')] ?? k).replace('{{count}}', String(o?.count ?? '')),
  }),
}))

import CreateProductStepInfo from '@/components/app/form/create-product-wizard/step-info'
import { CREATE_PRODUCT_WIZARD_DEFAULTS } from '@/schemas'

function Wrapper({ isLimit = false }: { isLimit?: boolean }) {
  const form = useForm({ defaultValues: { ...CREATE_PRODUCT_WIZARD_DEFAULTS, isLimit } })
  return (
    <QueryClientProvider client={new QueryClient()}>
      <FormProvider {...form}>
        <CreateProductStepInfo />
      </FormProvider>
    </QueryClientProvider>
  )
}

describe('CreateProductStepInfo', () => {
  it('renders fields and a collapsed options header', () => {
    render(<Wrapper />)
    expect(screen.getByPlaceholderText('Ví dụ: Cà phê sữa đá')).toBeInTheDocument()
    expect(screen.getByText('Tùy chọn thêm')).toBeInTheDocument()
    expect(screen.getByText('Không bắt buộc', { selector: 'span' })).toBeInTheDocument()
    expect(screen.queryByText('Bán chạy')).not.toBeInTheDocument()
  })
  it('shows the count of enabled switches', () => {
    render(<Wrapper isLimit />)
    expect(screen.getByText(/1 đang bật/)).toBeInTheDocument()
  })
  // Radix giữ vùng nội dung trong DOM với thuộc tính hidden khi đóng; một class display
  // (grid/flex/block) trên chính phần tử đó ghi đè hidden và để lại khung rỗng có viền.
  it('keeps the closed options panel truly hidden (no display class on the hidden element)', () => {
    const { container } = render(<Wrapper />)
    const closed = container.querySelectorAll('[data-state="closed"][hidden]')
    expect(closed.length).toBeGreaterThan(0)
    closed.forEach((el) => {
      expect(el.className).not.toMatch(/(^|\s)(grid|flex|block|inline-flex|inline-block)(\s|$)/)
    })
  })
  it('lays the switches out in 1 column on phones and 2 from sm', () => {
    render(<Wrapper />)
    fireEvent.click(screen.getByText('Tùy chọn thêm'))
    const grid = screen.getByText('Bán chạy').closest('.grid') as HTMLElement
    expect(grid).toHaveClass('grid-cols-1', 'sm:grid-cols-2', 'gap-x-4')
  })
})
