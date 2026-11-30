import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) =>
      opts?.price ? `${key}|${opts.price}` : opts?.count !== undefined ? `${key}|${opts.count}` : key,
  }),
}))

vi.mock('@/utils', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/utils')>()),
  showToast: vi.fn(),
}))

import { IMenuItem } from '@/types'
import { formatCurrency } from '@/utils'
import { ClientMenuItem } from '../client-menu-item'
import { cartLines, makeMenuItem, resetCart } from './menu-test-utils'

function renderItem(item: IMenuItem, onChooseOptions = vi.fn()) {
  render(
    <MemoryRouter>
      <ClientMenuItem item={item} onChooseOptions={onChooseOptions} />
    </MemoryRouter>,
  )
  return { onChooseOptions }
}

describe('ClientMenuItem', () => {
  beforeEach(() => resetCart())

  it('món 1 size: bấm + là thêm luôn, rồi tăng / giảm ngay trên thẻ', async () => {
    const user = userEvent.setup()
    const item = makeMenuItem()
    renderItem(item)

    await user.click(screen.getByRole('button', { name: 'menu.addItemAria' }))
    expect(cartLines()).toHaveLength(1)
    expect(cartLines()[0]).toMatchObject({ slug: 'p-mi-ca-phe-sua', quantity: 1, note: '' })
    expect(cartLines()[0].variant.slug).toBe('mi-ca-phe-sua-M')

    await user.click(screen.getByRole('button', { name: 'menu.addOneAria' }))
    expect(cartLines()[0].quantity).toBe(2)

    await user.click(screen.getByRole('button', { name: 'menu.removeOneAria' }))
    await user.click(screen.getByRole('button', { name: 'menu.removeOneAria' }))
    expect(cartLines()).toHaveLength(0)
    expect(screen.getByRole('button', { name: 'menu.addItemAria' })).toBeInTheDocument()
  })

  it('món nhiều size: bấm + mở bảng chọn size, chưa thêm gì vào giỏ', async () => {
    const user = userEvent.setup()
    const item = makeMenuItem({ sizes: [['S', 25000], ['L', 35000]] })
    const { onChooseOptions } = renderItem(item)

    await user.click(screen.getByRole('button', { name: 'menu.chooseOptionsFor' }))
    expect(onChooseOptions).toHaveBeenCalledWith(item)
    expect(cartLines()).toHaveLength(0)
  })

  it('món nhiều size khác giá hiện "Từ" giá thấp nhất sau khuyến mãi, kèm giá gốc gạch ngang', () => {
    renderItem(makeMenuItem({ sizes: [['S', 30000], ['L', 40000]], promotion: 10 }))
    expect(screen.getByText(`menu.priceFrom|${formatCurrency(27000)}`)).toBeInTheDocument()
    expect(screen.getByText(formatCurrency(30000))).toHaveClass('line-through')
    expect(screen.getByText('-10%')).toBeInTheDocument()
  })

  it('món hết hàng không có nút thêm', () => {
    renderItem(makeMenuItem({ isLimit: true, currentStock: 0 }))
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
    expect(screen.getAllByText('menu.outOfStock').length).toBeGreaterThan(0)
  })

  it('món giới hạn số lượng: hết phần còn lại thì khoá nút tăng', async () => {
    const user = userEvent.setup()
    renderItem(makeMenuItem({ isLimit: true, currentStock: 1 }))

    await user.click(screen.getByRole('button', { name: 'menu.addItemAria' }))
    expect(screen.getByRole('button', { name: 'menu.addOneAria' })).toBeDisabled()
  })
})
