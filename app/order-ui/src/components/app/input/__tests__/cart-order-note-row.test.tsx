import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}))

import { useOrderFlowStore } from '@/stores'
import { CartOrderNoteRow } from '../cart-order-note-row'

const description = () => useOrderFlowStore.getState().orderingData?.description

describe('CartOrderNoteRow', () => {
  beforeEach(() => {
    useOrderFlowStore.getState().clearOrderingData()
    useOrderFlowStore.getState().initializeOrdering()
  })

  it('đang đóng: chỉ là một dòng; bấm mở ô nhập có sẵn con trỏ, Enter để lưu', async () => {
    const { rerender } = render(<CartOrderNoteRow note="" />)

    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /menu\.orderNoteRow/ }))

    const input = screen.getByRole('textbox')
    expect(input).toHaveFocus()
    await userEvent.type(input, '  Mang ra cùng lúc {Enter}')

    expect(description()).toBe('Mang ra cùng lúc')
    rerender(<CartOrderNoteRow note={description() ?? ''} />)
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Mang ra cùng lúc/ })).toBeInTheDocument()
  })

  it('Esc huỷ: không lưu chữ đang gõ', async () => {
    useOrderFlowStore.getState().addOrderNote('Khách đợi gấp')
    render(<CartOrderNoteRow note="Khách đợi gấp" />)

    await userEvent.click(screen.getByRole('button', { name: /Khách đợi gấp/ }))
    await userEvent.type(screen.getByRole('textbox'), ' thêm{Escape}')

    expect(description()).toBe('Khách đợi gấp')
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
  })

  it('hiện ghi chú đã có (đọc từ description của giỏ)', () => {
    render(<CartOrderNoteRow note="Khách đợi gấp" />)
    expect(screen.getByRole('button', { name: /Khách đợi gấp/ })).toBeInTheDocument()
  })
})
