import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, it, expect, vi } from 'vitest'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}))

import { MenuCategoryNav } from '../menu-category-nav'

const sections = [
  { id: 'top-sell', title: 'bán chạy', count: 4 },
  { id: 'catalog-tea', title: 'trà', count: 3 },
]

describe('MenuCategoryNav', () => {
  it('viết hoa chữ đầu, kèm số món; chip đang xem có aria-current', () => {
    render(<MenuCategoryNav sections={sections} activeId="catalog-tea" onSelect={vi.fn()} />)

    const tea = screen.getByRole('button', { name: /Trà/ })
    expect(tea).toHaveTextContent('Trà3')
    expect(tea).toHaveAttribute('aria-current', 'true')
    expect(screen.getByRole('button', { name: /Bán chạy/ })).not.toHaveAttribute('aria-current')
  })

  it('bấm chip thì báo nhóm cần cuộn tới', async () => {
    const user = userEvent.setup()
    const onSelect = vi.fn()
    render(<MenuCategoryNav sections={sections} activeId="top-sell" onSelect={onSelect} />)

    await user.click(screen.getByRole('button', { name: /Trà/ }))
    expect(onSelect).toHaveBeenCalledWith('catalog-tea')
  })

  it('không có nhóm nào thì không hiện thanh', () => {
    const { container } = render(<MenuCategoryNav sections={[]} onSelect={vi.fn()} />)
    expect(container).toBeEmptyDOMElement()
  })
})
