import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}))

vi.mock('@/hooks', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/hooks')>()),
  useIsMobile: () => false,
}))

vi.mock('@/utils', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/utils')>()),
  showToast: vi.fn(),
}))

import { MenuItemOptions } from '../menu-item-options'
import { cartLines, makeMenuItem, resetCart } from './menu-test-utils'

describe('MenuItemOptions', () => {
  beforeEach(() => resetCart())

  it('thêm đúng size đã chọn, ghi chú nhanh + ghi chú gõ tay và số lượng', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    const item = makeMenuItem({ sizes: [['S', 25000], ['L', 35000]] })
    render(<MenuItemOptions item={item} onClose={onClose} />)

    await user.click(screen.getByRole('button', { name: /^L/ }))
    await user.click(screen.getByRole('button', { name: 'menu.quickNotes.lessIce' }))
    await user.type(screen.getByLabelText(/menu.note/), 'mang về')
    await user.click(screen.getByRole('button', { name: 'menu.increaseQuantity' }))
    await user.click(screen.getByRole('button', { name: 'menu.addToCartWithTotal' }))

    expect(cartLines()).toHaveLength(1)
    expect(cartLines()[0]).toMatchObject({
      quantity: 2,
      size: 'L',
      originalPrice: 35000,
      note: 'menu.quickNotes.lessIce, mang về',
    })
    expect(cartLines()[0].variant.slug).toBe('mi-ca-phe-sua-L')
    expect(onClose).toHaveBeenCalled()
  })

  it('size đầu tiên được chọn sẵn; bỏ chọn ghi chú nhanh thì không lưu', async () => {
    const user = userEvent.setup()
    const item = makeMenuItem({ sizes: [['S', 25000], ['L', 35000]] })
    render(<MenuItemOptions item={item} onClose={vi.fn()} />)

    expect(screen.getByRole('button', { name: /^S/ })).toHaveAttribute('aria-pressed', 'true')
    const lessSugar = screen.getByRole('button', { name: 'menu.quickNotes.lessSugar' })
    await user.click(lessSugar)
    await user.click(lessSugar)
    await user.click(screen.getByRole('button', { name: 'menu.addToCartWithTotal' }))

    expect(cartLines()[0]).toMatchObject({ size: 'S', quantity: 1, note: '' })
  })

  it('món giới hạn còn 1 phần thì không cho tăng số lượng', () => {
    const item = makeMenuItem({ sizes: [['S', 25000], ['L', 35000]], isLimit: true, currentStock: 1 })
    render(<MenuItemOptions item={item} onClose={vi.fn()} />)
    expect(screen.getByRole('button', { name: 'menu.increaseQuantity' })).toBeDisabled()
  })

  it('không có món thì không mở', () => {
    render(<MenuItemOptions item={null} onClose={vi.fn()} />)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('thêm lại đúng món, size, ghi chú đã có thì cộng vào dòng cũ; khác ghi chú thì thành dòng mới', async () => {
    const user = userEvent.setup()
    const item = makeMenuItem({ sizes: [['S', 25000], ['L', 35000]] })
    const { rerender } = render(<MenuItemOptions item={item} onClose={vi.fn()} />)
    await user.click(screen.getByRole('button', { name: 'menu.addToCartWithTotal' }))

    rerender(<MenuItemOptions item={null} onClose={vi.fn()} />)
    rerender(<MenuItemOptions item={item} onClose={vi.fn()} />)
    await user.click(screen.getByRole('button', { name: 'menu.increaseQuantity' }))
    await user.click(screen.getByRole('button', { name: 'menu.addToCartWithTotal' }))
    expect(cartLines()).toHaveLength(1)
    expect(cartLines()[0].quantity).toBe(3)

    rerender(<MenuItemOptions item={null} onClose={vi.fn()} />)
    rerender(<MenuItemOptions item={item} onClose={vi.fn()} />)
    await user.click(screen.getByRole('button', { name: 'menu.quickNotes.hot' }))
    await user.click(screen.getByRole('button', { name: 'menu.addToCartWithTotal' }))
    expect(cartLines()).toHaveLength(2)
    expect(cartLines()[1]).toMatchObject({ quantity: 1, note: 'menu.quickNotes.hot' })
  })
})
