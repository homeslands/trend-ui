import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}))
vi.mock('react-helmet', () => ({ Helmet: () => null }))
vi.mock('@/utils', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/utils')>()),
  showToast: vi.fn(),
}))

const menuItemRef: { current: unknown } = { current: null }
vi.mock('@/hooks', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/hooks')>()),
  useIsMobile: () => false,
  useSpecificMenuItem: () => ({ data: { result: menuItemRef.current }, isLoading: false }),
}))
// Món cùng loại gọi API menu riêng — đã có test ở trang menu cho thẻ món
vi.mock('../components', () => ({ RelatedMenuItems: () => <div>stub-related</div> }))

import { IMenuItem } from '@/types'
import ProductDetailPage from '../page'
import { cartLines, makeMenuItem, resetCart } from '../../menu/components/__tests__/menu-test-utils'

function renderPage(item: IMenuItem) {
  menuItemRef.current = item
  render(
    <MemoryRouter initialEntries={[`/menu-item?slug=${item.slug}`]}>
      <Routes>
        <Route path="/menu-item" element={<ProductDetailPage />} />
        <Route path="/cart" element={<div>stub-cart-page</div>} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('ProductDetailPage', () => {
  beforeEach(() => resetCart())

  it('chọn size, ghi chú nhanh + ghi chú gõ tay, số lượng rồi thêm vào giỏ', async () => {
    const user = userEvent.setup()
    renderPage(makeMenuItem({ sizes: [['S', 25000], ['L', 35000]] }))

    await user.click(screen.getByRole('button', { name: /^L/ }))
    await user.click(screen.getByRole('button', { name: 'menu.quickNotes.lessIce' }))
    await user.type(screen.getByLabelText(/menu.note/), 'mang về')
    await user.click(screen.getByRole('button', { name: 'menu.increaseQuantity' }))
    await user.click(screen.getByRole('button', { name: 'menu.addToCartWithTotal' }))

    expect(cartLines()).toHaveLength(1)
    expect(cartLines()[0]).toMatchObject({ size: 'L', quantity: 2, note: 'menu.quickNotes.lessIce, mang về' })
    expect(screen.getByText('stub-related')).toBeInTheDocument()
  })

  it('món một size thì không hiện phần chọn size', () => {
    renderPage(makeMenuItem({ sizes: [['M', 29000]] }))
    expect(screen.queryByText('menu.chooseSize')).toBeNull()
  })

  it('Mua ngay: thêm vào giỏ rồi sang trang giỏ hàng', async () => {
    const user = userEvent.setup()
    renderPage(makeMenuItem())

    await user.click(screen.getByRole('button', { name: 'menu.buyNow' }))
    expect(cartLines()).toHaveLength(1)
    expect(screen.getByText('stub-cart-page')).toBeInTheDocument()
  })

  it('món hết hàng: khoá cả hai nút và không có phần chọn', () => {
    renderPage(makeMenuItem({ isLimit: true, currentStock: 0 }))
    expect(screen.getByRole('button', { name: 'menu.buyNow' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'menu.outOfStock' })).toBeDisabled()
    expect(screen.queryByLabelText(/menu.note/)).toBeNull()
  })

  it('không có ảnh thì dùng ảnh mặc định; một ảnh thì không có dải ảnh nhỏ', () => {
    renderPage(makeMenuItem())
    const img = screen.getByRole('img', { name: 'Cà phê sữa' })
    expect(img.getAttribute('src')).not.toMatch(/\/$|undefined|null/)
    expect(screen.queryByRole('button', { name: 'product.imageNumber' })).toBeNull()
  })

  it('nhiều ảnh: bấm ảnh nhỏ để đổi ảnh lớn', async () => {
    const user = userEvent.setup()
    const item = makeMenuItem()
    item.product.image = 'a.jpg'
    item.product.images = ['b.jpg']
    renderPage(item)

    const thumbs = screen.getAllByRole('button', { name: 'product.imageNumber' })
    expect(thumbs).toHaveLength(2)
    await user.click(thumbs[1])
    expect(screen.getByRole('img', { name: 'Cà phê sữa' }).getAttribute('src')).toMatch(/b\.jpg$/)
  })
})
