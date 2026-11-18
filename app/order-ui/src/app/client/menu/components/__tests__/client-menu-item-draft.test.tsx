import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}))

vi.mock('@/utils', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/utils')>()),
  showToast: vi.fn(),
}))

import { useOrderFlowStore } from '@/stores'
import { IOrder, IOrderItem, IOrderToUpdate } from '@/types'
import { ClientMenuItem } from '../client-menu-item'
import { MenuCartTargetContext } from '../../hooks/use-menu-cart'
import { cartLines, makeMenuItem, resetCart } from './menu-test-utils'

// Màn sửa đơn bọc menu trong context 'draft': thẻ món phải ghi vào bản nháp của đơn đang
// sửa, không đụng tới giỏ tạo đơn.
const existingLine = {
  id: 'line-1',
  slug: 'order-item-1',
  productSlug: 'p-mi-tra-dao',
  name: 'Trà đào',
  quantity: 1,
  variant: { slug: 'mi-tra-dao-M' },
  note: '',
} as unknown as IOrderItem

function seedDraft(orderItems: IOrderItem[] = [existingLine]) {
  useOrderFlowStore.setState({
    updatingData: {
      originalOrder: { slug: 'order-1' } as unknown as IOrder,
      updateDraft: { slug: 'order-1', orderItems } as unknown as IOrderToUpdate,
      hasChanges: false,
    },
  })
}

const draftLines = () => useOrderFlowStore.getState().updatingData?.updateDraft.orderItems ?? []

function renderDraftItem(item = makeMenuItem()) {
  render(
    <MemoryRouter>
      <MenuCartTargetContext.Provider value="draft">
        <ClientMenuItem item={item} onChooseOptions={vi.fn()} />
      </MenuCartTargetContext.Provider>
    </MemoryRouter>,
  )
}

describe('ClientMenuItem trong màn sửa đơn', () => {
  beforeEach(() => {
    resetCart()
    seedDraft()
  })

  it('thêm món vào bản nháp sửa đơn, không vào giỏ tạo đơn', async () => {
    const user = userEvent.setup()
    renderDraftItem()

    await user.click(screen.getByRole('button', { name: 'menu.addItemAria' }))
    expect(draftLines()).toHaveLength(2)
    expect(draftLines()[1]).toMatchObject({ productSlug: 'p-mi-ca-phe-sua', quantity: 1 })
    expect(cartLines()).toHaveLength(0)

    // Bấm + trên thẻ: cộng vào chính dòng vừa thêm
    await user.click(screen.getByRole('button', { name: 'menu.addOneAria' }))
    expect(draftLines()).toHaveLength(2)
    expect(draftLines()[1].quantity).toBe(2)
  })

  it('món đã có trong đơn: thẻ hiện bộ tăng giảm của dòng đó', async () => {
    const user = userEvent.setup()
    renderDraftItem(makeMenuItem({ slug: 'mi-tra-dao', name: 'Trà đào' }))

    await user.click(screen.getByRole('button', { name: 'menu.addOneAria' }))
    expect(draftLines()).toHaveLength(1)
    expect(draftLines()[0].quantity).toBe(2)
  })

  it('món cuối của đơn: bấm − về 0 không xoá (xoá món cuối = huỷ đơn)', async () => {
    const user = userEvent.setup()
    renderDraftItem(makeMenuItem({ slug: 'mi-tra-dao', name: 'Trà đào' }))

    await user.click(screen.getByRole('button', { name: 'menu.removeOneAria' }))
    expect(draftLines()).toHaveLength(1)
    expect(draftLines()[0].quantity).toBe(1)
  })

  it('không dẫn sang trang chi tiết món', () => {
    renderDraftItem()
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
  })
})
