import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}))

import { useOrderFlowStore } from '@/stores'
import { IOrderItem, IProductVariant } from '@/types'
import { SystemCartItemRow } from '../system-cart-item-row'

const variant = { slug: 'v-m', price: 5000, size: { slug: 's-m', name: 'tiêu chuẩn' } } as IProductVariant

function seed(overrides: Partial<IOrderItem> = {}) {
  const store = useOrderFlowStore.getState()
  store.initializeOrdering()
  store.addOrderingItem({
    id: 'seed',
    slug: 'ca-phe-sua',
    image: '',
    name: 'Cà phê sữa',
    quantity: 1,
    size: 'tiêu chuẩn',
    allVariants: [variant],
    variant,
    originalPrice: 5000,
    description: '',
    isLimit: false,
    isGift: false,
    note: '',
    ...overrides,
  } as IOrderItem)
}

function currentItem() {
  return useOrderFlowStore.getState().orderingData!.orderItems[0]
}

function renderRow(onRemove = vi.fn()) {
  const utils = render(
    <SystemCartItemRow item={currentItem()} unitPrice={5000} onRemove={onRemove} />,
  )
  // Store đổi thì nơi gọi render lại với item mới — mô phỏng bằng rerender
  const sync = () =>
    utils.rerender(<SystemCartItemRow item={currentItem()} unitPrice={5000} onRemove={onRemove} />)
  return { ...utils, sync }
}

describe('SystemCartItemRow — ghi chú món', () => {
  beforeEach(() => {
    useOrderFlowStore.getState().clearOrderingData()
  })

  it('chưa có ghi chú: bấm "Ghi chú" mở ô nhập có sẵn con trỏ, Enter để lưu thành nhãn', async () => {
    seed()
    const { sync } = renderRow()

    await userEvent.click(screen.getByRole('button', { name: /menu\.addItemNote/ }))
    const input = screen.getByPlaceholderText('menu.itemNotePlaceholder')
    expect(input).toHaveFocus()

    await userEvent.type(input, '  ít đá  {Enter}')
    expect(currentItem().note).toBe('ít đá')

    sync()
    expect(screen.queryByPlaceholderText('menu.itemNotePlaceholder')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /ít đá/ })).toBeInTheDocument()
  })

  it('bấm ra ngoài ô nhập cũng lưu', async () => {
    seed()
    renderRow()

    await userEvent.click(screen.getByRole('button', { name: /menu\.addItemNote/ }))
    const input = screen.getByPlaceholderText('menu.itemNotePlaceholder')
    await userEvent.type(input, 'nóng')
    fireEvent.blur(input)

    expect(currentItem().note).toBe('nóng')
  })

  it('nhãn ghi chú nhanh: bấm để thêm (nối dấu phẩy), bấm lại để bỏ, ô nhập không bị đóng', async () => {
    seed()
    renderRow()

    await userEvent.click(screen.getByRole('button', { name: /menu\.addItemNote/ }))
    await userEvent.click(screen.getByRole('button', { name: 'menu.quickNotes.lessSugar' }))
    await userEvent.click(screen.getByRole('button', { name: 'menu.quickNotes.noIce' }))

    expect(currentItem().note).toBe('menu.quickNotes.lessSugar, menu.quickNotes.noIce')
    expect(screen.getByPlaceholderText('menu.itemNotePlaceholder')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'menu.quickNotes.lessSugar' }))
    expect(currentItem().note).toBe('menu.quickNotes.noIce')
  })

  it('Esc huỷ thay đổi: giữ ghi chú cũ, kể cả khi đã bấm nhãn nhanh', async () => {
    seed({ note: 'ít đường' })
    renderRow()

    await userEvent.click(screen.getByRole('button', { name: /ít đường/ }))
    await userEvent.click(screen.getByRole('button', { name: 'menu.quickNotes.noIce' }))
    const input = screen.getByPlaceholderText('menu.itemNotePlaceholder')
    await userEvent.type(input, ' gõ dở{Escape}')

    expect(currentItem().note).toBe('ít đường')
    expect(screen.queryByPlaceholderText('menu.itemNotePlaceholder')).not.toBeInTheDocument()
  })

  it('xoá hết chữ rồi lưu: món trở về nút "Ghi chú"', async () => {
    seed({ note: 'ít đường' })
    const { sync } = renderRow()

    await userEvent.click(screen.getByRole('button', { name: /ít đường/ }))
    const input = screen.getByPlaceholderText('menu.itemNotePlaceholder')
    await userEvent.clear(input)
    await userEvent.type(input, '{Enter}')

    expect(currentItem().note).toBe('')
    sync()
    expect(screen.getByRole('button', { name: /menu\.addItemNote/ })).toBeInTheDocument()
  })
})

describe('SystemCartItemRow — giá', () => {
  beforeEach(() => {
    useOrderFlowStore.getState().clearOrderingData()
  })

  it('đơn giá / món nằm dưới thành tiền (hàng 1), không chen vào hàng nút', () => {
    seed({ quantity: 2 })
    renderRow()

    const perUnit = screen.getByText(/order\.perUnit/)
    const total = screen.getByText(/10,000|10\.000/)
    expect(perUnit.parentElement).toBe(total.parentElement)
  })

  it('số lượng 1 không lặp đơn giá; số lượng > 1 hiện đơn giá / món', () => {
    seed()
    const { unmount } = renderRow()
    expect(screen.queryByText(/order\.perUnit/)).not.toBeInTheDocument()
    unmount()

    useOrderFlowStore.getState().clearOrderingData()
    seed({ quantity: 2 })
    renderRow()
    expect(screen.getByText(/order\.perUnit/)).toBeInTheDocument()
  })

  it('nút xoá gọi onRemove', async () => {
    seed()
    const onRemove = vi.fn()
    renderRow(onRemove)

    await userEvent.click(screen.getByRole('button', { name: 'menu.removeItem' }))
    expect(onRemove).toHaveBeenCalledTimes(1)
  })
})
